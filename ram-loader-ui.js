(() => {
  const button = document.getElementById('ram-load');
  const status = document.getElementById('ram-load-status');
  if (!button || !status) return;

  button.addEventListener('click', () => {
    if (window.Android && typeof Android.requestRamLoad === 'function') {
      Android.requestRamLoad();
    } else {
      status.textContent = 'Carregamento RAM disponível somente no aplicativo Android.';
    }
  });

  window.__ramLoaderStatus = (message, percent, finished, success) => {
    status.textContent = String(message || 'Carregador RAM');
    status.dataset.state = success ? 'success' : (finished ? 'error' : 'busy');
    button.disabled = !finished && Number(percent) < 100;
    button.textContent = button.disabled ? 'Carregando firmware RAM…' : 'Carregar firmware RAM';
  };
})();
