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
    // Keep the control disabled through the final jump; 100% bytes is not RAM_READY.
    button.disabled = !finished;
    button.textContent = button.disabled ? 'Carregando firmware RAM…' : 'Carregar firmware RAM';
  };
})();
