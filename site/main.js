// Small progressive enhancements for the static landing page. No tracking, no external calls.
(function () {
  document.documentElement.classList.remove('no-js');

  var toggle = document.querySelector('.nav-toggle');
  var links = document.getElementById('nav-links');
  if (toggle && links) {
    var setNav = function (open) {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Toggle navigation');
    };
    toggle.addEventListener('click', function () {
      setNav(!links.classList.contains('open'));
    });
    links.addEventListener('click', function (event) {
      if (event.target && event.target.closest && event.target.closest('a')) setNav(false);
    });
    document.addEventListener('click', function (event) {
      if (!links.classList.contains('open')) return;
      if (links.contains(event.target) || toggle.contains(event.target)) return;
      setNav(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && links.classList.contains('open')) {
        setNav(false);
        toggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 760 && links.classList.contains('open')) setNav(false);
    });
  }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var revealItems = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach(function (el) { el.classList.add('in'); });
  } else {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    revealItems.forEach(function (el) { observer.observe(el); });
  }

  document.querySelectorAll('.copy-btn').forEach(function (button) {
    button.addEventListener('click', function () {
      var target = document.getElementById(button.getAttribute('data-copy-target'));
      if (!target) return;
      var text = target.innerText;
      var done = function () {
        var label = button.querySelector('.copy-label');
        if (!label) return;
        var old = label.textContent;
        label.textContent = 'Copied';
        button.classList.add('copied');
        window.setTimeout(function () {
          label.textContent = old;
          button.classList.remove('copied');
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    });
  });

  function fallbackCopy(text, done) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
    document.body.removeChild(area);
  }

  // Screenshot preview: open any capture full screen, tap the image to toggle natural size.
  var lightbox = document.getElementById('lightbox');
  if (lightbox) {
    var lightboxImg = document.getElementById('lightboxImg');
    var lightboxCaption = document.getElementById('lightbox-caption');
    var lightboxHint = document.getElementById('lightboxHint');
    var lightboxScroll = document.getElementById('lightboxScroll');
    var lightboxClose = lightbox.querySelector('.lightbox-close');
    var lastTrigger = null;
    var zoomed = false;

    var setZoom = function (on) {
      zoomed = !!on && !!lightboxImg;
      lightbox.classList.toggle('is-zoomed', zoomed);
      if (lightboxHint) lightboxHint.textContent = zoomed ? 'Tap the image to fit' : 'Tap the image to zoom';
      if (!lightboxScroll) return;
      if (zoomed) {
        window.requestAnimationFrame(function () {
          lightboxScroll.scrollLeft = Math.max(0, (lightboxScroll.scrollWidth - lightboxScroll.clientWidth) / 2);
          lightboxScroll.scrollTop = Math.max(0, (lightboxScroll.scrollHeight - lightboxScroll.clientHeight) / 2);
        });
      } else {
        lightboxScroll.scrollLeft = 0;
        lightboxScroll.scrollTop = 0;
      }
    };

    var finishClose = function () {
      document.documentElement.classList.remove('has-lightbox');
      lightbox.classList.remove('is-zoomed');
      zoomed = false;
      if (lightboxHint) lightboxHint.textContent = 'Tap the image to zoom';
      if (lastTrigger && document.contains(lastTrigger) && typeof lastTrigger.focus === 'function') lastTrigger.focus();
      lastTrigger = null;
    };

    var closeLightbox = function () {
      if (typeof lightbox.close === 'function' && lightbox.hasAttribute('open')) {
        lightbox.close();
      } else {
        lightbox.removeAttribute('open');
        finishClose();
      }
    };

    var openLightbox = function (trigger) {
      var img = trigger.querySelector('img');
      if (!img || !lightboxImg) return;
      lastTrigger = trigger;
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt || '';
      var figure = trigger.closest('figure');
      var captionEl = figure ? figure.querySelector('figcaption') : null;
      var barEl = trigger.closest('.shot') ? trigger.closest('.shot').querySelector('.shot-bar-left > span:last-child') : null;
      var caption = captionEl ? captionEl.textContent.replace(/\s+/g, ' ').trim() : '';
      if (!caption && barEl) caption = barEl.textContent.replace(/\s+/g, ' ').trim();
      if (lightboxCaption) lightboxCaption.textContent = caption;
      setZoom(false);
      document.documentElement.classList.add('has-lightbox');
      if (typeof lightbox.showModal === 'function') {
        if (!lightbox.hasAttribute('open')) lightbox.showModal();
      } else {
        lightbox.setAttribute('open', '');
      }
      if (lightboxClose) lightboxClose.focus();
    };

    document.querySelectorAll('.shot-open').forEach(function (button) {
      button.addEventListener('click', function () { openLightbox(button); });
    });
    if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
    if (lightboxImg) lightboxImg.addEventListener('click', function () { setZoom(!zoomed); });
    lightbox.addEventListener('click', function (event) { if (event.target === lightbox) closeLightbox(); });
    if (lightboxScroll) lightboxScroll.addEventListener('click', function (event) { if (event.target === lightboxScroll) closeLightbox(); });
    lightbox.addEventListener('cancel', function (event) {
      event.preventDefault();
      closeLightbox();
    });
    lightbox.addEventListener('close', finishClose);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && lightbox.hasAttribute('open') && typeof lightbox.showModal !== 'function') closeLightbox();
    });
  }

  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
