// Playback for the project page. The video cards follow the supplementary slides of the paper.
//  - [data-seq]         the videos play one after another in reading order. The playing card is highlighted, the others
//                       are dimmed and keep their frame, and after the last one the cycle starts again.
//  - [data-reel-group]  model comparison: the third column shows one model at a time. The current model plays together
//                       with the real play; when it ends the next model scrolls in. The two arrows and the mouse
//                       wheel over the column switch models.
//  - [data-sync]        the small clips of the pipeline figure start together and restart together.
//  - other video[data-auto] (the project video) plays while it is on screen.
//  - A click on a video card enlarges it. The Autoplay switch and the reduce-motion preference stop automatic playback.
const autoplayButton = document.querySelector('#autoplay-toggle');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const zoom = document.querySelector('#zoom');
const HOLD_MS = 900;            // pause of a synchronized group on its last frames
const NEXT_MS = 450;            // pause between two videos of a sequence
const CYCLE_MS = 1100;          // pause before a sequence starts again
const REEL_MS = 700;            // pause before the next model scrolls in
const controllers = [];
let autoplay = !motionPreference.matches;
let zoomOpen = false;

const safePlay = video => { video.play().catch(() => { /* blocked autoplay: the enlarged view still has controls */ }); };
// Back to the first frame. A clip that has not played yet is left alone, because seeking would hide its poster image.
const rewind = video => { if (video.currentTime > 0) { try { video.currentTime = 0; } catch (error) { /* not loaded yet */ } } };
const cellOf = video => video.closest('.cell');
const active = controller => autoplay && controller.visible && !document.hidden && !zoomOpen;
function refresh(controller) { if (active(controller)) controller.play(); else controller.pause(); }
function refreshAll() { controllers.forEach(refresh); }

// A video that plays on its own and keeps its native controls.
function single(video) {
  const c = {
    element: video, visible: false, manualPause: false, pagePause: false,
    play() { if (!c.manualPause && video.paused && !video.ended) safePlay(video); },
    pause() { if (!video.paused) { c.pagePause = true; video.pause(); } }
  };
  video.addEventListener('play', () => { c.manualPause = false; });
  video.addEventListener('pause', () => {
    if (!c.pagePause && !video.ended) c.manualPause = true;
    c.pagePause = false;
  });
  return c;
}

// Clips that start together, hold their last frame, and restart together.
function synchronized(element) {
  const videos = [...element.querySelectorAll('video')];
  let timer = null;
  const c = {
    element, visible: false,
    play() {
      if (videos.every(video => video.ended)) { restartSoon(); return; }
      videos.forEach(video => { if (video.paused && !video.ended) safePlay(video); });
    },
    pause() { clearTimeout(timer); timer = null; videos.forEach(video => video.pause()); }
  };
  function restartSoon() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      videos.forEach(rewind);
      if (active(c)) videos.forEach(safePlay);
    }, HOLD_MS);
  }
  videos.forEach(video => video.addEventListener('ended', () => {
    if (active(c) && videos.every(item => item.ended)) restartSoon();
  }));
  return c;
}

// Videos that play one after another.
function sequence(element) {
  const videos = [...element.querySelectorAll('video')];
  let index = 0, timer = null, started = false;
  function show(n) {
    clearTimeout(timer); timer = null;
    index = n % videos.length;
    if (index === 0) videos.forEach(video => { video.pause(); rewind(video); });
    videos.forEach((video, j) => {
      if (j !== index) video.pause();
      cellOf(video).classList.toggle('playing', j === index);
    });
    rewind(videos[index]);
    safePlay(videos[index]);
  }
  function next() {
    timer = setTimeout(() => {
      timer = null;
      if (active(c)) show(index + 1);
    }, index === videos.length - 1 ? CYCLE_MS : NEXT_MS);
  }
  const c = {
    element, visible: false,
    play() {
      element.classList.add('running');
      if (!started) { started = true; show(0); return; }
      const video = videos[index];
      if (video.ended || video.error) { if (!timer) next(); }
      else if (video.paused) safePlay(video);
    },
    pause() {
      clearTimeout(timer); timer = null;
      videos.forEach(video => video.pause());
      if (!autoplay) element.classList.remove('running');
    },
    restart() {
      clearTimeout(timer); timer = null; started = false; index = 0;
      videos.forEach(video => { video.pause(); rewind(video); cellOf(video).classList.remove('playing'); });
    }
  };
  videos.forEach(video => {
    const done = () => { if (videos[index] === video && started && active(c) && !timer) next(); };
    video.addEventListener('ended', done);
    video.addEventListener('error', done);
  });
  return c;
}

// Model comparison: the real play beside a column that shows one model at a time.
function reelGroup(element) {
  const reel = element.querySelector('.reel');
  const items = [...reel.querySelectorAll('.cell')];
  const real = element.querySelector('.cell.real');
  const realVideo = real.querySelector('video');
  const up = element.querySelector('.rnav.up'), down = element.querySelector('.rnav.down');
  const videoOf = item => item.querySelector('video');
  const centre = item => item.offsetTop - (reel.clientHeight - item.offsetHeight) / 2;   // scroll position that centres a card
  let index = 0, timer = null, started = false;
  function show(n, smooth, byUser) {
    clearTimeout(timer); timer = null;
    index = ((n % items.length) + items.length) % items.length;
    items.forEach((item, j) => {
      item.classList.toggle('playing', j === index);
      if (j !== index) videoOf(item).pause();
    });
    up.hidden = index === 0;
    down.hidden = index === items.length - 1;
    reel.scrollTo({ top: centre(items[index]), behavior: smooth && !motionPreference.matches ? 'smooth' : 'auto' });
    real.classList.add('playing');
    [realVideo, videoOf(items[index])].forEach(video => {
      rewind(video);
      if (active(c) || (byUser && !zoomOpen)) safePlay(video);
    });
  }
  function next() {
    timer = setTimeout(() => {
      timer = null;
      if (active(c)) show(index + 1, true);
    }, REEL_MS);
  }
  const c = {
    element, visible: false,
    play() {
      element.classList.add('running');
      if (!started) { started = true; show(0, false); return; }
      const video = videoOf(items[index]);
      if (video.ended || video.error) { if (!timer) next(); return; }
      [realVideo, video].forEach(item => { if (item.paused && !item.ended) safePlay(item); });
    },
    pause() {
      clearTimeout(timer); timer = null;
      realVideo.pause();
      items.forEach(item => videoOf(item).pause());
      if (!autoplay) element.classList.remove('running');
    },
    restart() {
      clearTimeout(timer); timer = null; started = false; index = 0;
      [realVideo, ...items.map(videoOf)].forEach(video => { video.pause(); rewind(video); });
      items.forEach(item => item.classList.remove('playing'));
      real.classList.remove('playing');
      up.hidden = true; down.hidden = false;
      reel.scrollTop = 0;
    }
  };
  items.forEach(item => {
    const done = () => { if (items[index] === item && started && active(c) && !timer) next(); };
    videoOf(item).addEventListener('ended', done);
    videoOf(item).addEventListener('error', done);
  });
  up.addEventListener('click', () => { started = true; element.classList.add('running'); show(index - 1, true, true); });
  down.addEventListener('click', () => { started = true; element.classList.add('running'); show(index + 1, true, true); });
  // The mouse wheel (or a two-finger swipe) over the model column moves one model per gesture. At the first and the
  // last model the page scrolls on as usual.
  let wheelLocked = false, wheelSum = 0, quietTimer = null, lockTimer = null;
  const unlockWheel = () => { wheelLocked = false; clearTimeout(quietTimer); clearTimeout(lockTimer); };
  element.querySelector('.mgen').addEventListener('wheel', event => {
    if (zoomOpen || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const direction = event.deltaY > 0 ? 1 : -1;
    if (wheelLocked) {                                   // the rest of the same gesture
      event.preventDefault();
      clearTimeout(quietTimer); quietTimer = setTimeout(unlockWheel, 180);
      return;
    }
    if (direction > 0 ? index === items.length - 1 : index === 0) { wheelSum = 0; return; }
    event.preventDefault();
    wheelSum += event.deltaY * (event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 400 : 1);
    if (Math.abs(wheelSum) < 40) return;
    wheelSum = 0; wheelLocked = true;
    started = true; element.classList.add('running');
    show(index + direction, true, true);
    quietTimer = setTimeout(unlockWheel, 180);
    lockTimer = setTimeout(unlockWheel, 550);
  }, { passive: false });
  if ('ResizeObserver' in window) new ResizeObserver(() => { reel.scrollTop = centre(items[index]); }).observe(reel);
  return c;
}

document.querySelectorAll('[data-reel-group]').forEach(element => controllers.push(reelGroup(element)));
document.querySelectorAll('[data-seq]').forEach(element => controllers.push(sequence(element)));
document.querySelectorAll('[data-sync]').forEach(element => controllers.push(synchronized(element)));
document.querySelectorAll('video[data-auto]').forEach(video => {
  if (!video.closest('[data-reel-group], [data-seq], [data-sync]')) controllers.push(single(video));
});

// Sport switches: show the panels of the chosen sport within the section and start their clips from the beginning.
document.querySelectorAll('[data-sport-switcher]').forEach(root => {
  const buttons = [...root.querySelectorAll('[data-sport]')];
  const panels = [...root.querySelectorAll('[data-sport-panel]')];
  buttons.forEach(button => button.addEventListener('click', () => {
    const sport = button.dataset.sport;
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    panels.forEach(panel => {
      const show = panel.dataset.sportPanel === sport;
      if (show === !panel.hidden) return;
      const inside = controllers.filter(c => c.element === panel || panel.contains(c.element));
      inside.forEach(c => { c.pause(); if (show && c.restart) c.restart(); });
      panel.hidden = !show;
    });
  }));
});

// Enlarged view of one video.
if (zoom) {
  const zoomVideo = zoom.querySelector('video');
  const zoomCaption = zoom.querySelector('.zoom-cap');
  const closeButton = zoom.querySelector('.zoom-close');
  let opener = null;
  function openZoom(button) {
    const video = button.querySelector('video');
    if (!video) return;
    opener = button;
    zoomOpen = true;
    refreshAll();
    zoomCaption.textContent = button.dataset.cap || '';
    zoomVideo.src = video.getAttribute('src');
    zoom.hidden = false;
    document.body.classList.add('zoomed');
    safePlay(zoomVideo);
    closeButton.focus();
  }
  function closeZoom() {
    if (zoom.hidden) return;
    zoom.hidden = true;
    document.body.classList.remove('zoomed');
    zoomVideo.pause();
    zoomVideo.removeAttribute('src');
    zoomVideo.load();
    zoomOpen = false;
    refreshAll();
    if (opener) opener.focus({ preventScroll: true });
  }
  document.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => openZoom(button)));
  zoom.addEventListener('click', event => { if (event.target !== zoomVideo) closeZoom(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeZoom(); });
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const c = controllers.find(item => item.element === entry.target);
      const viewport = entry.rootBounds ? entry.rootBounds.height : window.innerHeight;
      c.visible = entry.isIntersecting &&
        (entry.intersectionRatio >= 0.4 || entry.intersectionRect.height >= 0.5 * viewport);
      if (c.visible && !c.warmed) {                      // load the clips of a group when it first comes into view
        c.warmed = true;
        (c.element.matches('video') ? [c.element] : [...c.element.querySelectorAll('video')])
          .forEach(video => { video.preload = 'auto'; });
      }
      refresh(c);
    });
  }, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] });
  controllers.forEach(c => observer.observe(c.element));
} else {
  autoplayButton.hidden = true;
}

function updateAutoplay(enabled) {
  autoplay = enabled;
  autoplayButton.setAttribute('aria-pressed', String(enabled));
  refreshAll();
}
autoplayButton.addEventListener('click', () => updateAutoplay(!autoplay));
motionPreference.addEventListener('change', event => updateAutoplay(!event.matches));
document.addEventListener('visibilitychange', refreshAll);
updateAutoplay(autoplay);
