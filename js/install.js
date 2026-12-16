'use strict';

(() => {
  const standalone = matchMedia('(display-mode: standalone)');
  const buttons = document.querySelectorAll('[data-install]');
  const dialog = document.getElementById('installHelp');
  let prompt;
  let installed = navigator.standalone === true;
  const translations = {
    ar: {
      title:'تثبيت المصحف المعلم', button:'تثبيت التطبيق', close:'إغلاق',
      local:'للتثبيت على ويندوز شغّل Start-Quran.cmd من مجلد المشروع، ثم اضغط «تثبيت التطبيق» في Chrome أو Edge. على الهاتف افتح الموقع عبر HTTPS.',
      ios:'افتح الموقع في سفاري واضغط «مشاركة»، ثم «إضافة إلى الشاشة الرئيسية». فعّل «فتح كتطبيق ويب» إن ظهر، ثم اضغط «إضافة».',
      android:'من قائمة ⋮ في Chrome اختر «إضافة إلى الشاشة الرئيسية»، ثم «تثبيت». إذا ظهر «إنشاء اختصار» فقط، انتظر اكتمال التحميل وتحقق من اتصالك.',
      desktop:'في Chrome أو Edge اضغط رمز التثبيت في شريط العنوان، أو اختر تثبيت الموقع كتطبيق من قائمة المتصفح. إذا كان مثبّتًا فافتحه من قائمة ابدأ.'
    },
    en: {
      title:'Install Teacher Quran',button:'Install app',close:'Close',
      local:'On Windows run Start-Quran.cmd from the project folder, then install in Chrome or Edge. On mobile open the site over HTTPS.',
      ios:'In Safari choose Share, then Add to Home Screen. Enable Open as Web App if shown and tap Add.',
      android:'In Chrome open ⋮, choose Add to Home screen, then Install.',
      desktop:'Use the install icon in the address bar or the install option in the Chrome or Edge menu.'
    },
    fr: {
      title:'Installer le Coran Enseignant',button:'Installer l’application',close:'Fermer',
      local:'Sous Windows, lancez Start-Quran.cmd depuis le dossier du projet, puis installez dans Chrome ou Edge. Sur mobile, utilisez HTTPS.',
      ios:'Dans Safari, touchez Partager puis Sur l’écran d’accueil. Activez Ouvrir comme app web si proposé puis touchez Ajouter.',
      android:'Dans Chrome, ouvrez ⋮ puis Ajouter à l’écran d’accueil et Installer.',
      desktop:'Utilisez l’icône d’installation dans la barre d’adresse ou le menu de Chrome ou Edge.'
    }
  };
  const copy = () => translations[document.documentElement.lang] || translations.ar;
  function update() {
    for (const button of buttons) {
      button.hidden = installed || standalone.matches;
      button.textContent = copy().button;
    }
  }
  function help() {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const platform = !isSecureContext || location.protocol==='file:' ? 'local'
      : ios ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'desktop';
    document.getElementById('installHeading').textContent = copy().title;
    document.getElementById('installInstructions').textContent = copy()[platform];
    document.getElementById('installClose').textContent = copy().close;
    dialog.showModal();
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    if (dialog.open) dialog.close();
    update();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    prompt = null;
    dialog.close();
    update();
  });
  standalone.addEventListener?.('change', update);
  document.addEventListener('quran:langchange', update);
  for (const button of buttons) {
    button.addEventListener('click', async () => {
      if (!prompt) return help();
      const current = prompt;
      prompt = null;
      try {
        await current.prompt();
        await current.userChoice;
      } catch { help(); }
    });
  }
  update();
})();
