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
