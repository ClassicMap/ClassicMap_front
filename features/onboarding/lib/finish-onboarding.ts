interface FinishOnboarding {
  save: () => Promise<void>;
  /** 닫기 단추로 나가는 중인가 */
  closing: boolean;
  onSaveFailed: () => void;
  leave: () => void;
}

/**
 * 취향 묻기를 끝낸다. 「시작하기」는 저장돼야 나가고, 닫기는 저장이 안 돼도 알린 뒤 나간다.
 * 닫기까지 저장을 기다리면 연결이 끊긴 동안 이 화면에 갇힌다
 */
export async function finishOnboarding({
  save,
  closing,
  onSaveFailed,
  leave,
}: FinishOnboarding): Promise<void> {
  try {
    await save();
  } catch {
    onSaveFailed();
    if (!closing) return;
  }
  leave();
}
