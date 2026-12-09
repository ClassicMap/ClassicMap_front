package expo.modules.nowplayingactions

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.media3.session.CommandButton
import androidx.media3.session.SessionCommand
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.video.playbackService.PlaybackSessionExtras

class SaveButtonOptions : Record {
  @Field
  var saved: Boolean = false

  @Field
  var title: String = ""

  /** 이 단추가 가리키는 연주(작품, 원본 영상). 누름과 함께 돌려보내 JS 가 지금 곡과 맞는지 본다 */
  @Field
  var pieceId: Int = 0

  @Field
  var sourceId: Long = 0
}

/** 하트 단추가 가리키는 연주 */
private data class SaveTarget(val pieceId: Int, val sourceId: Long)

/**
 * 잠금 화면·알림 미디어 카드(expo-video 의 재생 알림)에
 * - 누르면 열 링크(앱 스킴 주소, JS 가 받아 지금 곡 화면을 연다)와
 * - 「레퍼토리에 담기」 하트 단추를 붙인다.
 * 실제로 세션·알림에 넣는 일은 patches/expo-video+58.0.14.patch 의 PlaybackSessionExtras 가 한다.
 *
 * 카드를 눌러 들어온 인텐트는 여기서 받아 지운다. 앱이 살아 있으면 onAction(open)을 보내고,
 * 액티비티가 새로 만들어졌으면(뒤로로 나간 뒤 등) JS 가 다시 붙을 때 consumePendingOpen 으로 가져간다.
 * 링크가 액티비티 인텐트에 남아 있으면 화면을 다시 만들 때마다 또 열리므로 지운다
 */
class NowPlayingActionsModule : Module() {
  /** 아직 JS 가 가져가지 않은 카드 누름 */
  @Volatile
  private var pendingOpen = false

  /** 지금 하트 단추가 가리키는 연주 */
  @Volatile
  private var saveTarget: SaveTarget? = null

  private fun takeOpenIntent(intent: Intent?) {
    val data = intent?.data ?: return
    if (data.host != LINK_HOST && data.path?.trim('/') != LINK_HOST) return
    intent.data = null
    pendingOpen = true
    sendEvent(ACTION_EVENT, mapOf("action" to "open"))
  }

  override fun definition() = ModuleDefinition {
    Name("NowPlayingActions")

    Events(ACTION_EVENT)

    OnCreate {
      // 컨트롤러(System UI)는 붙을 때 받은 명령만 보낸다. 단추를 나중에 켜도 되게 지금 허락해 둔다
      PlaybackSessionExtras.customActions = setOf(SAVE_ACTION)
      PlaybackSessionExtras.onCustomAction = { action ->
        val target = saveTarget
        if (action == SAVE_ACTION && target != null) {
          // JS 는 숫자로 받아 === 로 대조한다. Long 은 Double 로 넘어가 같은 값이 된다
          sendEvent(
            ACTION_EVENT,
            mapOf("action" to "save", "pieceId" to target.pieceId, "sourceId" to target.sourceId)
          )
          true
        } else {
          false
        }
      }
    }

    OnNewIntent { intent -> takeOpenIntent(intent) }

    OnActivityEntersForeground { takeOpenIntent(appContext.currentActivity?.intent) }

    Function("consumePendingOpen") {
      val pending = pendingOpen
      pendingOpen = false
      pending
    }

    OnDestroy {
      PlaybackSessionExtras.onCustomAction = null
      PlaybackSessionExtras.update(null, emptyList())
    }

    Function("configure") { url: String?, save: SaveButtonOptions? ->
      val context = appContext.reactContext ?: return@Function
      val activity = url?.let {
        // 앱의 시작 액티비티로 곧장 보낸다(스킴 intent-filter 에 기대지 않는다). singleTask 라 떠 있으면 onNewIntent
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
          ?: Intent().setPackage(context.packageName)
        val intent = launch.setAction(Intent.ACTION_VIEW).setData(Uri.parse(it))
        PendingIntent.getActivity(
          context,
          0,
          intent,
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
      }
      saveTarget = save?.let { SaveTarget(it.pieceId, it.sourceId) }
      val buttons = save?.let {
        listOf(
          CommandButton.Builder(
            if (it.saved) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED
          )
            .setDisplayName(it.title)
            .setSessionCommand(SessionCommand(SAVE_ACTION, Bundle.EMPTY))
            .build()
        )
      } ?: emptyList()
      PlaybackSessionExtras.update(activity, buttons)
    }
  }

  companion object {
    private const val ACTION_EVENT = "onAction"
    private const val SAVE_ACTION = "CLASSICMAP_SAVE"
    /** JS NOW_PLAYING_LINK_PATH 와 같아야 한다 (classicmap-front://now-playing) */
    private const val LINK_HOST = "now-playing"
  }
}
