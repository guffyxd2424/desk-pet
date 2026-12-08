// Point the download buttons at the files in the newest GitHub release.
// If GitHub can't be reached, the buttons keep linking to the Releases page.
(function () {
  var REPO = 'guffyxd2424/desk-pet';
  function set(key, fn) {
    document.querySelectorAll('[data-dl="' + key + '"]').forEach(fn);
  }

  fetch('https://api.github.com/repos/' + REPO + '/releases/latest')
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (rel) {
      var urls = {};
      (rel.assets || []).forEach(function (f) {
        if (/\.exe$/i.test(f.name)) urls.win = f.browser_download_url;
        else if (/mac-arm64.*\.zip$/i.test(f.name)) urls['mac-arm'] = f.browser_download_url;
        else if (/mac-x64.*\.zip$/i.test(f.name)) urls['mac-x64'] = f.browser_download_url;
      });
      Object.keys(urls).forEach(function (k) { set(k, function (a) { a.href = urls[k]; }); });
      var version = (rel.tag_name || '').replace(/^v/, '');
      if (version) set('version', function (p) { p.textContent = 'Version ' + version + '. Installed pets keep themselves up to date.'; });
    })
    .catch(function () {});
})();

// Demo reel: starts muted and looping; tap the video or the button for sound.
(function () {
  var v = document.getElementById('reel'), b = document.getElementById('reel-sound');
  if (!v || !b) return;
  function toggle() {
    v.muted = !v.muted;
    if (!v.muted) { v.play(); }
    b.textContent = v.muted ? '🔇 Tap for sound' : '🔊 Sound on';
    b.setAttribute('aria-pressed', String(!v.muted));
  }
  b.addEventListener('click', toggle);
  v.addEventListener('click', toggle);
  // Respect reduced motion: don't autoplay, show the poster until tapped.
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); v.pause(); }
})();

// Light password gate in front of the download buttons. This only keeps out
// casual visitors: the files are still public on the GitHub Releases page.
(function () {
  var HASH = 'c3d35d7d0ba57dc597198ff8d299ffafa18be0de2af0e488c774eda090ba3be0'; // sha256('deskpet:' + password)
  var KEY = 'deskpet-unlocked';
  var dlg = document.getElementById('pw'), form = document.getElementById('pw-form');
  var input = document.getElementById('pw-input'), err = document.getElementById('pw-error');
  if (!dlg || !dlg.showModal) return;
  var pending = null;
  function unlocked() { try { return localStorage.getItem(KEY) === HASH; } catch (e) { return false; } }
  function sha256(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    });
  }
  document.querySelectorAll('[data-dl="win"],[data-dl="mac-arm"],[data-dl="mac-x64"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (unlocked()) return;
      e.preventDefault();
      pending = a;
      input.value = ''; err.hidden = true;
      dlg.showModal(); input.focus();
    });
  });
  document.getElementById('pw-cancel').addEventListener('click', function () { dlg.close(); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    sha256('deskpet:' + input.value).then(function (h) {
      if (h !== HASH) {
        err.hidden = false; input.select();
        dlg.classList.remove('shake'); void dlg.offsetWidth; dlg.classList.add('shake');
        return;
      }
      try { localStorage.setItem(KEY, HASH); } catch (e2) {}
      dlg.close();
      if (pending) location.href = pending.href;
    });
  });
})();
