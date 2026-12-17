(() => {
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  if (!/mac/i.test(platform) || navigator.maxTouchPoints > 1) return;
  for (const link of document.querySelectorAll('a.agent-download')) {
    link.href = './QA_Tool_Agent_macOS_0.7.11.zip';
    link.download = 'QA_Tool_Agent_macOS_0.7.11.zip';
    link.textContent = 'macOS Agent 0.7.11 다운로드 (테스트용)';
    const step = link.closest('.agent-step');
    if (step) step.querySelector('.muted').textContent =
      'ZIP을 풀고 Start.command를 실행하세요. 첫 설치 시 인터넷 연결이 필요합니다. Python과 ADB는 자동으로 준비됩니다.';
  }
  const help = document.getElementById('iosHelpDialog');
  if (help) {
    help.querySelector('p').textContent = 'Mac에서 iPhone 또는 iPad가 보이지 않으면 아래 순서로 확인하세요.';
    const list = help.querySelector('ol');
    list.replaceChildren();
    for (const text of ['데이터 케이블로 연결하고 기기 잠금을 해제하세요.',
      'Finder에서 기기를 선택하고 Mac과 기기 양쪽에서 신뢰를 확인하세요.',
      'Agent 실행 상태를 확인하고 연결된 단말을 새로고침하세요.']) {
      const li = document.createElement('li');
      li.textContent = text;
      list.append(li);
    }
  }
})();
