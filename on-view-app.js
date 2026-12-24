/* On View · unfunded.ai/on-view/ (22 Dec 2026). The app: a photo of a painting and its size; the painting hangs on the wall of a room
 * at its real size; the picture is saved. Everything happens on this device. No photo, no size and no name is ever sent anywhere. */
(function () {
	'use strict';
	var SQ = window.Squared, OV = window.OV, OVF = window.OVF;
	var app = document.getElementById('app'), pick = document.getElementById('pick'), pickWall = document.getElementById('pickwall');
	var sheetWrap = document.getElementById('sheet-wrap'), sheet = document.getElementById('sheet');
	var UA = navigator.userAgent || '';
	var IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
	var DEMO = /[?&]demo\b/.test(location.search);     // the phone on the website: starts on the first screen like the real app, and remembers nothing
	var KEEP = 2400, PREV = 1600, SMALL = 480, IN = 0.0254;   // a painting or a wall photo is kept at most KEEP pixels on its long side
	function narrow() { return window.matchMedia ? window.matchMedia('(max-width:980px)').matches : window.innerWidth <= 980; }

	/* ---------- words (English here; Spanish in on-view-es.js, keyed by the English text) ---------- */
	/* What On View remembers between visits: the language, inches or centimeters, and the frame last chosen. Never a photo, a size or a name. */
	var KEY = 'unfunded-on-view', kept = {};
	if (!DEMO) try { kept = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { kept = {}; }
	function keep(k, v) { kept[k] = v; if (!DEMO) try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {} }
	var asked = (/[?&]lang=(en|es)\b/.exec(location.search) || [])[1];
	var LANG = asked || (kept.lang === 'en' || kept.lang === 'es' ? kept.lang : /^es/i.test(navigator.language || '') ? 'es' : 'en'), WORDS = null;
	function setLang(l) {
		LANG = l; WORDS = l === 'es' ? window.ON_VIEW_ES : null; document.documentElement.lang = l;
		var hb = document.getElementById('helpbtn'); if (hb) hb.setAttribute('aria-label', T('Help'));
		var hm = document.getElementById('home'); if (hm) hm.setAttribute('aria-label', T('On View, to the first screen'));
		Array.prototype.forEach.call(document.querySelectorAll('#langsw button'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
		var ls = document.getElementById('langsw'); if (ls) ls.setAttribute('aria-label', T('Language'));
	}
	/* who made the app: near the top of Help, in quiet grey. Never on the first screen and never on a saved picture. */
	function credit() { return '<p class="credit">' + T('Made by {1}', '<a href="https://unfunded.ai/' + (LANG === 'es' ? 'es/' : '') + '" target="_blank" rel="noopener">unfunded.ai</a>') + '</p>'; }
	function T(s) {
		var t = WORDS && WORDS[s] != null ? WORDS[s] : s, i;
		for (i = 1; i < arguments.length; i++) t = t.split('{' + i + '}').join(arguments[i]);
		return t;
	}
	function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function say(t) { var s = document.getElementById('say'); if (!s) return; s.textContent = ''; setTimeout(function () { s.textContent = t; }, 60); }
	function undoBtn(act) { return ' <button type="button" class="textbtn" data-act="' + act + '">' + T('Undo') + '</button>'; }

	/* ---------- what is open ---------- */
	var S = {
		screen: 'start',               // 'start', 'size' (how big is the painting), 'room' (the painting in a room), 'wall' (measuring your own wall)
		art: null,                     // the painting: { name, photo, str, canvas, straight, found, note, thumb, cache }
		h: '', w: '', unit: kept.unit === 'cm' || kept.unit === 'in' ? kept.unit : LANG === 'es' ? 'cm' : 'in', thick: 'thick', other: '', tried: false, sizeKey: '',
		room: null,                    // the room on view: an id from rooms/rooms.json, or 'own'
		at: {},                        // per room: { pos: { x, z } in metres on the wall, k: how much the corners were pulled (1 = the real size) }
		own: null,                     // your own wall, measured
		wall: null,                    // the wall photo while it is measured
		line: null, undo: null,        // the line under the room ({ text, undo }) and what its Undo puts back
		home: null,                    // what the Undo on the first screen brings back after the logo was pressed
		pick: {},                      // for a room that comes in several shapes: the shape last chosen
		frame: null,                   // the frame round the painting: { id, step } (step = which of the frame's widths), or null. It stays from room to room
		framing: false, fkind: '', fsteps: {},   // the frame tray is open; the kind of frame it shows; the width last tapped for each kind
		busy: false, pending: null, lastDone: 0, saveNote: '', saveBad: false, startNote: '', startBad: false, ver: 1
	};
	if (kept.frame && OVF && OVF.get(kept.frame.id) && OVF.get(kept.frame.id).widths[kept.frame.step] != null) S.frame = { id: kept.frame.id, step: kept.frame.step };
	var ROOMS = [], R = {};             // the rooms in the order of rooms.json; R[id] holds what has been loaded of a room
	var V = null, M = null, io = null;  // the big room (V), the measuring stage (M), the watcher that draws the small rooms as they come into view
	var roomsReady = fetch('rooms/rooms.json').then(function (r) { if (!r.ok) throw new Error('rooms'); return r.json(); }).then(function (j) {
		ROOMS = j.rooms; ROOMS.forEach(function (r) { R[r.id] = { id: r.id, name: r.name, kind: r.kind, scene: r.scene || r.id, pw: r.w || 4, ph: r.h || 3 }; });
	});
	roomsReady.catch(function () {});

	/* ---------- pictures ---------- */
	function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
	function dims(src) { return { w: src.naturalWidth || src.videoWidth || src.width, h: src.naturalHeight || src.videoHeight || src.height }; }
	/* a smaller copy, halved step by step so fine detail turns into a clean average and not into speckle */
	function scaled(src, sw, sh, tw, th) {
		var c, w = sw, h = sh, from = src, g;
		while (w / 2 >= tw * 1.0001 && h / 2 >= th * 1.0001) {
			w = Math.max(tw, Math.round(w / 2)); h = Math.max(th, Math.round(h / 2));
			c = canvasOf(w, h); g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
			g.drawImage(from, 0, 0, w, h); from = c;
		}
		c = canvasOf(tw, th); g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		g.drawImage(from, 0, 0, tw, th);
		return c;
	}
	function fit(w, h, long) { var k = Math.min(1, long / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; }
	function decode(file) {
		function viaImg() {
			return new Promise(function (ok, no) {
				var url = URL.createObjectURL(file), img = new Image();
				img.onload = function () { ok(img); };
				img.onerror = function () { URL.revokeObjectURL(url); no(new Error('unreadable')); };
				img.src = url;
			});
		}
		if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); }).catch(viaImg);
		return viaImg();
	}
	function release(src) { try { if (src && src.close) src.close(); else if (src && src.src && src.src.indexOf('blob:') === 0) URL.revokeObjectURL(src.src); } catch (e) {} }
	function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }
	function bytes(blob) {
		if (blob.arrayBuffer) return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); });
		return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(new Uint8Array(r.result)); }; r.onerror = no; r.readAsArrayBuffer(blob); });
	}
	function toBlob(c, q) { return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/jpeg', q); }); }
	function loadImg(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(new Error('load')); }; i.src = src; }); }
	function pixels(im) { var c = canvasOf(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height); }
	function scaleQ(q, k) { return q.map(function (p) { return { x: p.x * k, y: p.y * k }; }); }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

	/* ---------- the rooms ---------- */
	/* what a room needs to be drawn small: its file, its small picture, its light, what stands in front of its wall */
	function bits(id) {
		var r = R[id]; if (!r) return Promise.reject(new Error('room'));
		if (r.bitsP) return r.bitsP;
		r.bitsP = fetch('rooms/' + id + '.json').then(function (x) { if (!x.ok) throw new Error('room'); return x.json(); }).then(function (j) {
			return Promise.all([loadImg('rooms/' + j.small), loadImg('rooms/' + j.light), j.front ? loadImg('rooms/' + j.front.picture) : null]).then(function (a) {
				r.json = j; r.small = a[0]; r.light = pixels(a[1]); r.front = a[2]; r.cam = OV.camera(j.camera); return r;
			});
		});
		r.bitsP.catch(function () { r.bitsP = null; });
		return r.bitsP;
	}
	/* the room at full size: fetched only when it is opened; the two last opened are kept */
	var bigs = [];
	function big(id) {
		var r = R[id];
		if (r.bigP) return r.bigP;
		r.bigP = bits(id).then(function () { return loadImg('rooms/' + r.json.picture); }).then(function (im) {
			r.big = im; bigs = bigs.filter(function (x) { return x !== id; }); bigs.push(id);
			while (bigs.length > 2) { var o = R[bigs.shift()]; if (o && o.id !== S.room) { o.big = null; o.bigP = null; } }
			return r;
		});
		r.bigP.catch(function () { r.bigP = null; });
		return r.bigP;
	}
	function curRoom() { return S.room === 'own' ? S.own : R[S.room] || null; }
	function nb(t) { return String(t).replace(/On View/g, 'On\u00a0View'); }   // the name stays on one line
	function roomName(r) { return r.id === 'own' ? T('Your own wall') : (r.name && (r.name[LANG] || r.name.en)) || ''; }

	/* ---------- the size ---------- */
	var FR = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
	/* a typed number: 30, 30.5, 30,5, 30½, 30 1/2 */
	function num(s) {
		var t = String(s == null ? '' : s).trim().replace(/[\u00a0\u2009]/g, ' '), m, v = 0;
		if (!t) return 0;
		if (/^(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) v = parseFloat(t.replace(',', '.'));
		else if ((m = /^(\d+)?\s*([½¼¾⅓⅔⅛⅜⅝⅞])$/.exec(t))) v = (m[1] ? +m[1] : 0) + FR[m[2]];
		else if ((m = /^(\d+)[\s-]+(\d+)\s*\/\s*(\d+)$/.exec(t))) v = +m[3] ? +m[1] + m[2] / m[3] : 0;
		else if ((m = /^(\d+)\s*\/\s*(\d+)$/.exec(t))) v = +m[2] ? m[1] / m[2] : 0;
		return isFinite(v) && v > 0 ? v : 0;
	}
	function whyBad(v, thick) {
		if (/^\s*-?(\d+[.,]?\d*|[.,]\d+)\s*$/.test(String(v))) return T('Use a number above zero.');
		if (thick) return S.unit === 'cm' ? T('Type just a number, like 4 or 2.5.') : T('Type just a number, like 1.5 or 0.75.');
		return S.unit === 'cm' ? T('Type just a number, like 76 or 76.5.') : T('Type just a number, like 30 or 30.5.');
	}
	function bad(v) { return String(v == null ? '' : v).trim() !== '' && !num(v); }
	function fmt(v) { return String(Math.round(v * 100) / 100); }
	function unitWord(u) { return (u || S.unit) === 'cm' ? 'cm' : T('in'); }
	function sizeText() { return fmt(num(S.h)) + ' × ' + fmt(num(S.w)) + ' ' + unitWord(); }
	function toM(v, u) { return (u || S.unit) === 'cm' ? v / 100 : v * IN; }
	function depthM() {
		if (S.thick === 'other' && num(S.other)) return toM(num(S.other));
		return S.unit === 'cm' ? (S.thick === 'thin' ? 0.02 : 0.04) : (S.thick === 'thin' ? 0.75 : 1.5) * IN;
	}
	function realSize() { return { w: toM(num(S.w)), h: toM(num(S.h)), d: depthM() }; }                 // the painting itself
	function frameSpec() { return (S.frame && OVF && OVF.get(S.frame.id)) || null; }
	function hung() { var s = realSize(), f = frameSpec(); return f ? OVF.outer(s, f, S.frame.step) : s; }   // what hangs on the wall: the painting, with its frame when it has one
	function sizeOf(id) { var k = at(id).k, s = hung(); return { w: s.w * k, h: s.h * k, d: s.d * k }; }
	function bareOf(id) { var k = at(id).k, s = realSize(); return { w: s.w * k, h: s.h * k, d: s.d * k }; }   // the painting alone, as shown in this room
	function frameSig() { return S.frame ? S.frame.id + '/' + S.frame.step : ''; }
	/* what the renderer needs to draw the frame in this room: how far in the painting sits, the frame's sides, and its picture */
	function frameArg(id) {
		var f = frameSpec(); if (!f) return undefined;
		var k = at(id).k, st = S.frame.step, wIn = toM(num(S.w)) / IN, hIn = toM(num(S.h)) / IN;
		return { m: OVF.margin(f, st) * IN * k, side: OVF.side(f), picture: function (pxPerM) { return OVF.picture(f, st, wIn, hIn, pxPerM * IN * k); } };
	}
	function sizeKey() { return num(S.h) + 'x' + num(S.w) + 'x' + depthM().toFixed(4) + S.unit; }

	/* ---------- where the painting hangs ---------- */
	function at(id) { return S.at[id] || (S.at[id] = { k: 1, pos: null }); }
	function fits(r, size) { var wl = r.json.wall; return size.w <= wl.x_to - wl.x_from + 1e-9 && size.h <= wl.z_to - wl.z_from + 1e-9; }
	/* the painting stays on the free wall: never over a door, a plant or a lamp, never under the ceiling */
	function clampPos(r, size, p) {
		var wl = r.json.wall, x = p.x, z = p.z;
		if (size.w <= wl.x_to - wl.x_from) x = clamp(x, wl.x_from + size.w / 2, wl.x_to - size.w / 2);
		if (size.h <= wl.z_to - wl.z_from) z = clamp(z, wl.z_from + size.h / 2, wl.z_to - size.h / 2);
		return { x: x, z: z };
	}
	/* at first: over the middle of the furniture with a hand's width between, or at eye height in a gallery */
	function homePos(r, size) { var hg = r.json.hang; return clampPos(r, size, { x: hg.x_m, z: hg.bottom_m != null ? hg.bottom_m + size.h / 2 : hg.center_m }); }
	function posOf(r) { var a = at(r.id); if (!a.pos) a.pos = homePos(r, sizeOf(r.id)); return a.pos; }
	function tooBig(r) { return !!(r && r.json && !fits(r, sizeOf(r.id))); }
	function galleryFits() {                                                   // a gallery that can hold it, as far as the rooms opened so far tell
		var gs = ROOMS.filter(function (x) { return x.kind === 'gallery'; }).map(function (x) { return R[x.id]; });
		return gs.some(function (g) { return g.json && fits(g, sizeOf(g.id)); });
	}
	function frameTooBig(r) { return !!(S.frame && r && r.json && tooBig(r) && fits(r, bareOf(r.id))); }   // the painting fits, the frame round it does not
	function tooBigText(r) {
		if (frameTooBig(r)) return T('Too big for this wall with this frame.');
		if (r.id === 'own') return T('This painting is bigger than your photo of the wall. Step back and take a photo that shows more wall.');
		return r.json.kind !== 'gallery' && galleryFits() ? T('This painting is bigger than this wall. Try a gallery.') : T('This painting is bigger than this wall.');
	}
	function tooBigHTML(r) {
		if (frameTooBig(r)) return esc(T('Too big for this wall with this frame.')) + (S.frame.step > 0 ? ' <button type="button" class="textbtn" data-act="fthin">' + T('Frame thinner') + '</button>' : '') + ' <button type="button" class="textbtn" data-act="fnone">' + T('Remove frame') + '</button>';
		if (r.id !== 'own' && r.json.kind !== 'gallery' && galleryFits()) return esc(T('This painting is bigger than this wall.')) + ' <button type="button" class="textbtn" data-act="gallery">' + T('Try a gallery') + '</button>';
		return esc(tooBigText(r));
	}
	function openGallery() {                                                   // the first gallery that holds it (or one not opened yet, which may)
		var gs = ROOMS.filter(function (x) { return x.kind === 'gallery'; }), g = gs.filter(function (x) { var q = R[x.id]; return q && q.json && fits(q, sizeOf(x.id)); })[0] || gs.filter(function (x) { return !(R[x.id] && R[x.id].json); })[0];
		if (g) openRoom(g.id);
	}
	function stopText(r, want, at) {                                            // the finger went on where the painting could not follow: say which way it is stopped
		if (!want || !V) return null;
		var a = r.cam.project(at.x, 0, at.z), b = r.cam.project(want[0], 0, want[1]), dx = (b[0] - a[0]) * V.k, dy = (b[1] - a[1]) * V.k;
		if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return null;               // a snap to the middle is smaller than this
		return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? T('It cannot go any lower here.') : T('It cannot go any higher here.')) : (dx > 0 ? T('It cannot go further right here.') : T('It cannot go further left here.'));
	}
	function pullText(k) { var n = Math.round(Math.abs(k - 1) * 100); return k > 1 ? T('Shown {1}% bigger.', n) : T('Shown {1}% smaller.', n); }
	function backBtn() { return ' <button type="button" class="textbtn" data-act="lineundo">' + T('Back to real size') + '</button>'; }

	/* ---------- the painting: open the photo, straighten it when there is wall round it ---------- */
	var artIds = 0;
	function prepare(file) {
		return Promise.all([decode(file), bytes(file).catch(function () { return null; })]).then(function (a) {
			var src = a[0], n = dims(src);
			if (!n.w || !n.h) throw new Error('unreadable');
			var note = a[1] ? SQ.readSize(a[1]) : null;                                             // a picture from Squared carries its size
			var f = fit(n.w, n.h, KEEP), photo = scaled(src, n.w, n.h, f.w, f.h); release(src);
			var art = { id: ++artIds, name: file.name || '', photo: photo, str: null, canvas: photo, straight: false, found: false, note: note, cache: {} };
			if (note) return art;
			return tick().then(function () { straighten(art); return art; });
		});
	}
	/* Squared's corner finder, with Squared's own steps. Only a painting that clearly stands on a wall is straightened; a photo
	   that is already only the painting is used as it is (there the finder may see a shape inside the painting, at the edge). */
	function straighten(art) {
		var ph = art.photo, W = ph.width, H = ph.height, p = fit(W, H, PREV), prev = scaled(ph, W, H, p.w, p.h);
		var pd = prev.getContext('2d').getImageData(0, 0, p.w, p.h), s = fit(p.w, p.h, SMALL), small = scaled(prev, p.w, p.h, s.w, s.h);
		var det = SQ.detect(small.getContext('2d').getImageData(0, 0, s.w, s.h));
		if (!det.found || det.confidence < 0.6) return;
		var m = Math.max(s.w, s.h) * 0.01;
		if (det.corners.some(function (c) { return c.x < m || c.y < m || c.x > s.w - m || c.y > s.h - m; })) return;
		if (SQ._.quadArea(det.corners) / (s.w * s.h) < 0.04) return;
		art.found = true;
		var q = scaleQ(det.corners, p.w / s.w); q = SQ.refine(pd, q, Math.max(8, p.w * 0.01)).corners;
		var fr = SQ.frame(pd, q); if (!fr) { var ar = SQ.around(pd, q); if (ar) fr = { outer: ar.outer, inner: q }; }   // a frame is left out: the size typed is the painting's
		art.framed = !!fr;
		try { art.wall = SQ.wallTint(pd, fr ? [fr.inner, fr.outer] : [q]); } catch (e) { art.wall = null; }   // the wall round the painting, for True color: read once, while it is still in the photo
		var corners = SQ.tuck(scaleQ(fr ? fr.inner : q, W / p.w), Math.max(1.5, Math.max(W, H) / 650));      // a hair inside the corners, so no thread of wall is left
		var out = SQ.outSize(corners, SQ.aspect(corners, W, H), 9e6, KEEP), Hm = SQ.homography(corners, out.width, out.height);
		if (!Hm) return;
		var data = ph.getContext('2d').getImageData(0, 0, W, H), c = canvasOf(out.width, out.height), g = c.getContext('2d'), o = g.createImageData(out.width, out.height);
		SQ.warpRows(data.data, W, H, Hm, o.data, out.width, 0, out.height, 'linear');
		g.putImageData(o, 0, 0);
		art.str = c; art.canvas = c; art.straight = true;
	}
	/* ---------- True color, the same as in Squared: the tint of the room's light taken out of the painting, and darker or lighter.
	   art.tone = { g: [red, green, blue] while True color is on, or null, light: -1..1 from the slider }, art.lastG: what True color did last.
	   The photo is never changed: art.photo and art.str stay as they came; art.canvas is what the rooms and the saved picture show. ---------- */
	var SUN = function (r, cls) { var a = '', i; for (i = 0; i < 8; i++) { var t = i * Math.PI / 4; a += 'M' + (12 + Math.cos(t) * (r + 2.6)).toFixed(1) + ' ' + (12 + Math.sin(t) * (r + 2.6)).toFixed(1) + 'L' + (12 + Math.cos(t) * (r + 5)).toFixed(1) + ' ' + (12 + Math.sin(t) * (r + 5)).toFixed(1); } return '<svg class="sun ' + cls + '" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="' + r + '"/><path d="' + a + '"/></svg>'; };
	var WHY = { colour: 'The wall in your photo has a color of its own.', nowall: 'Your photo shows too little wall.', dark: 'The wall in your photo is too dark to read.', bright: 'The wall in your photo is burnt out white.', mixed: 'On View cannot read the wall in your photo.' };
	function baseOf(a) { return a.straight && a.str ? a.str : a.photo; }
	function toned(a) { return !!(a && a.tone && (a.tone.g || a.tone.light)); }
	function colorOn(a) { return !!(a && a.tone && a.tone.g); }
	function tablesOf(a) { return toned(a) ? SQ.toneTables(a.tone.g, a.tone.light) : null; }
	function toneKey(a) { return (a.straight ? 's' : 'p') + '|' + (toned(a) ? (a.tone.g ? a.tone.g.join(',') : '') + '|' + a.tone.light : ''); }
	/* what the rooms show follows the switch and the slider; made once per change, at the painting's full size */
	function syncTone(a, force) {
		if (!a) return;
		if (a.tone && !a.tone.g && !a.tone.light) a.tone = null;
		var key = toneKey(a); if (!force && (a.toneKey === key || (a.toneKey === undefined && !toned(a)))) { a.toneKey = key; return; }
		a.toneKey = key;
		var b = baseOf(a), tb = tablesOf(a);
		if (!tb) a.canvas = b;
		else { var c = canvasOf(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); var d = g.getImageData(0, 0, c.width, c.height); SQ.applyTone(d.data, tb); g.putImageData(d, 0, 0); a.canvas = c; }
		a.cache = {}; a.thumb = thumbOf(a.canvas); S.ver++;
	}
	function pickLine() {
		var lead = S.pickMsg ? S.pickMsg + ' ' + T('Tap another one.') : (S.pickWhy && WHY[S.pickWhy] ? T(WHY[S.pickWhy]) + ' ' : '') + T('Tap a spot in the painting that should be white.');
		return esc(lead) + ' <button type="button" class="textbtn" data-act="tintcancel">' + T('Cancel') + '</button>';
	}
	/* True color is a switch, and looks like one. The line under it is always there: what the switch is for while it is off, and the other way while it is on */
	function toneHTML() {
		var a = S.art, on = colorOn(a);
		return '<button type="button" class="chip" data-act="tint" role="switch" aria-describedby="tonemsg" aria-checked="' + (!!S.pickTint || on) + '">' + T('True color') + '<i class="switch" aria-hidden="true"></i></button>' +
			'<label class="light"><span class="vh">' + T('Darker or lighter') + '</span>' + SUN(2.6, 'dim') + '<input type="range" data-f="light" min="-100" max="100" step="5" value="' + Math.round(((a.tone && a.tone.light) || 0) * 100) + '">' + SUN(4.2, '') + '</label>' +
			'<p class="tone-msg" id="tonemsg">' + (S.pickTint ? pickLine() :
				on ? '<button type="button" data-act="tintpick">' + T('True color is on. Colors still wrong?') + ' <br><u>' + T('Tap something white in the painting') + '</u></button>' :
				T('Too yellow or too blue?') + ' <br>' + T('True color fixes it.')) + '</p>';
	}
	function toneChanged(keepRow) {
		var a = S.art; if (!a) return;
		if (a.tone && !a.tone.g && !a.tone.light) a.tone = null;
		drawPaint();
		var row = document.getElementById('tone'); if (row && !keepRow) row.innerHTML = toneHTML();
	}
	function endPick(words) { S.pickTint = false; S.pickMsg = ''; S.pickWhy = ''; toneChanged(); if (words) say(words); refocus('[data-act="tint"]'); }
	function pickAt(cv, e) {                                      // a tap on the painting while On View asks for something white
		var a = S.art, r = cv.getBoundingClientRect(); if (!a || !r.width || !r.height) return;
		var b = baseOf(a), f = fit(b.width, b.height, 900), pd = scaled(b, b.width, b.height, f.w, f.h).getContext('2d').getImageData(0, 0, f.w, f.h);
		var res = SQ.tintOf(pd, (e.clientX - r.left) / r.width * f.w, (e.clientY - r.top) / r.height * f.h, Math.max(2, Math.min(f.w, f.h) * 0.008));
		if (res.why) {
			S.pickMsg = res.why === 'dark' ? T('That spot is too dark to read.') : res.why === 'bright' ? T('That spot is burnt out white in the photo.') : T('That spot has a strong color of its own.');
			toneChanged(); say(S.pickMsg); return;
		}
		if (!a.tone) a.tone = { g: null, light: 0 };
		a.tone.g = a.lastG = res.gains; S.pickTint = false; S.pickMsg = ''; S.pickWhy = ''; toneChanged(); syncTone(a); say(T('The tint is out of the picture.')); refocus('[data-act="tint"]');
	}
	function thumbOf(c) { var f = fit(c.width, c.height, 240); return scaled(c, c.width, c.height, f.w, f.h).toDataURL('image/jpeg', 0.85); }
	function isPhoto(f) { return f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(f.name || '')); }
	function unreadable(name) {
		return /\.hei[cf]$/i.test(name || '') ? T('“{1}” is an iPhone photo in the HEIC format, and this browser cannot open those. Open On View on the iPhone and add it there, or save it as a JPEG first.', name)
			: T('“{1}” could not be opened as a photo. Try a JPEG or a PNG.', name || T('This file'));
	}
	/* a short message where the person is looking: under the buttons on the first screen, under the painting or under the room */
	function note(text, isBad) {
		var el = document.getElementById(S.screen === 'room' ? 'line' : S.screen === 'size' ? 'artnote' : S.screen === 'wall' ? 'wallmsg' : 'startnote');
		if (S.screen === 'start') { S.startNote = text; S.startBad = !!isBad; }
		if (el) { el.textContent = text; el.classList.toggle('bad', !!isBad); }
		if (text) say(text);
	}
	function addPainting(file, example) {
		if (!file) return;
		if (!isPhoto(file)) { note(T('That file is not a photo.'), true); return; }
		if (S.busy) return;
		S.busy = true; note(T('Opening the photo…'), false);
		prepare(file).then(function (art) {
			art.thumb = thumbOf(art.canvas);
			S.busy = false; S.art = art; S.at = {}; S.ver++; S.framing = false; S.line = null; S.undo = null; S.pending = null; S.saveNote = ''; S.home = null; S.tried = false;
			if (example) {                                                                     // a made-up painting of 30 × 60 × 1½ in
				art.example = true;
				if (S.unit === 'cm') { S.h = '76.2'; S.w = '152.4'; } else { S.h = '30'; S.w = '60'; }
				S.thick = 'thick'; S.other = ''; toRooms(); return;
			}
			if (art.note) {                                                                    // the size came with the picture
				var u = art.note.unit === 'cm' ? 'cm' : 'in', d = +art.note.d || 0;
				S.unit = u; S.h = String(art.note.h); S.w = String(art.note.w);
				var thin = u === 'cm' ? 2 : 0.75, thick = u === 'cm' ? 4 : 1.5;
				if (!d || Math.abs(d - thick) < 0.01) { S.thick = 'thick'; S.other = ''; } else if (Math.abs(d - thin) < 0.01) { S.thick = 'thin'; S.other = ''; } else { S.thick = 'other'; S.other = String(d); }
				toRooms({ text: T('The size came with the picture: {1}.', sizeText()), undo: false }); return;
			}
			S.h = ''; S.w = ''; S.screen = 'size'; render(); window.scrollTo(0, 0);
			var hf = app.querySelector('[data-f="h"]'); if (hf && !TOUCH) try { hf.focus({ preventScroll: true }); } catch (e) {}
		}, function () { S.busy = false; note(unreadable(file.name), true); });
	}
	function example() {
		fetch('example.jpg').then(function (r) { if (!r.ok) throw new Error('example'); return r.blob(); }).then(function (b) {
			addPainting(new File([b], T('Example painting') + '.jpg', { type: 'image/jpeg' }), true);
		}).catch(function () { note(T('The example could not be opened.'), true); });
	}
	function toRooms(line) {
		roomsReady.then(function () {
			var key = sizeKey(); if (key !== S.sizeKey) { S.sizeKey = key; S.at = {}; S.ver++; }
			if (!S.room || !R[S.room] && S.room !== 'own' || (S.room === 'own' && !S.own)) S.room = ROOMS[0].id;
			S.screen = 'room'; S.line = line || null; S.undo = null; render(); window.scrollTo(0, 0);
			ROOMS.forEach(function (x) { if (x.kind === 'gallery') bits(x.id).then(function () { var c = curRoom(), ln = document.getElementById('line'); if (c && c.json && tooBig(c) && ln && !S.line) ln.innerHTML = lineHTML(); }, function () {}); });   // so the line can offer a gallery that holds it
		}, function () { note(T('The rooms could not be opened. Check your internet connection and try again.'), true); });
	}

	/* ---------- the screens ---------- */
	function hdr() { var tp = document.querySelector('.top'); if (tp) document.documentElement.style.setProperty('--hdr', tp.offsetHeight + 'px'); }   // how tall the top bar is: on a phone the room stays right under it while a frame is picked
	function render() {
		V = null; M = null; if (io) { io.disconnect(); io = null; }
		hdr();
		if (S.screen !== 'size') { S.pickTint = false; S.pickMsg = ''; S.pickWhy = ''; }
		app.innerHTML = S.screen === 'size' && S.art ? sizeScreen() : S.screen === 'room' && S.art ? roomScreen() : S.screen === 'wall' && S.wall ? wallScreen() : startScreen();
		app.classList.toggle('busy', !!S.busy);
		if (S.screen === 'size' && S.art) { drawPaint(); sizeMsg(); }
		else if (S.screen === 'room' && S.art) { buildView(); watchTiles(); showCurrent(false); }
		else if (S.screen === 'wall' && S.wall) { buildMeasure(); wallMsg(); }
	}
	function startScreen() {
		return '<section class="start"><div>' +
			'<h1 class="big">' + T('See your painting on a wall, at its real size.') + '</h1>' +
			'<p class="sub">' + nb(T('Add a photo of your painting and type its size. On View hangs it in beautiful rooms, so you and your buyers see how big it really is.')) + '</p>' +
			'<p class="tip"><b>' + T('A crooked photo is fine.') + '</b> ' + nb(T('On View straightens it by itself.')) + '</p>' +
			'<div class="start-act">' +
				'<button type="button" class="btn go" data-act="add">' + T('Add your painting') + '</button>' +
				'<button type="button" class="btn" data-act="example">' + T('Try it with an example') + '</button>' +
				'<p class="small">' + T('Your painting never leaves this device. No account.') + '</p>' +
				'<p class="msg' + (S.startBad ? ' bad' : '') + '" id="startnote">' + esc(S.startNote) + (S.home ? undoBtn('homeundo') : '') + '</p>' +
			'</div></div>' +
			'<figure class="hero"><img src="hero.jpg" width="1200" height="900" alt="' + esc(T('A bedroom with a painting of 30 by 60 inches above the bed')) + '"><figcaption>' + T('A painting of 30 × 60 in, at its real size.') + '</figcaption></figure>' +
		'</section>' +
		'<div class="steps">' +
			'<div><b>' + T('Add your painting') + '</b><span>' + T('A photo, and the size typed once.') + '</span></div>' +
			'<div><b>' + T('Pick a room') + '</b><span>' + T('Every room already shows your painting.') + '</span></div>' +
			'<div><b>' + T('Save the picture') + '</b><span>' + T('For your website, a buyer or a show.') + '</span></div>' +
		'</div>';
	}

	/* how big is the painting */
	function field(f, label, value) {
		return '<label' + (f === 'other' ? ' class="len"' : '') + '><span>' + label + '</span><span class="unit-box"><input class="field" data-f="' + f + '" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="' + esc(value) + '" aria-invalid="' + bad(value) + '"><i aria-hidden="true">' + unitWord() + '</i></span></label>';
	}
	function sizeScreen() {
		var cm = S.unit === 'cm';
		function chip(v, label) { return '<button type="button" class="chip" data-thick="' + v + '" aria-pressed="' + (S.thick === v) + '">' + label + '</button>'; }
		return '<section class="work"><div class="stage-col">' +
			'<div class="paint-panel" id="paint"></div>' +
			(S.art.example ? '' : '<div class="tone" id="tone" role="group" aria-label="' + esc(T('Color')) + '">' + toneHTML() + '</div>') +
			'<p class="msg" id="artnote">' + artNoteHTML() + '</p>' +
		'</div><div class="side"><div class="size-card fields">' +
			'<h2>' + T('How big is the painting?') + '</h2>' +
			'<div class="size">' + field('h', T('Height'), S.h) + field('w', T('Width'), S.w) + '</div>' +
			'<div class="seg" role="group" aria-label="' + esc(T('Unit')) + '"><button type="button" data-unit="in" aria-pressed="' + !cm + '">' + T('inches') + '</button><button type="button" data-unit="cm" aria-pressed="' + cm + '">' + T('centimeters') + '</button></div>' +
			'<div class="thick"><span class="label" id="thicklabel">' + T('How thick is the canvas?') + '</span>' +
				'<div class="thick-row" role="group" aria-labelledby="thicklabel">' + (cm ? chip('thin', '2 cm') + chip('thick', '4 cm') : chip('thin', '¾ ' + T('in')) + chip('thick', '1½ ' + T('in'))) + chip('other', T('Other')) + '</div>' +
				(S.thick === 'other' ? field('other', T('Other thickness'), S.other) : '') +
				'<p class="small">' + (cm ? T('Not sure? Leave it as it is. Most canvases are 2 cm or 4 cm.') : T('Not sure? Leave it as it is. Most canvases are ¾ in or 1½ in.')) + '</p>' +
			'</div>' +
			'<div id="sizemsg"></div>' +
			'<button type="button" class="btn go" data-act="rooms">' + T('Pick a room') + '</button>' +
		'</div></div></section>';
	}
	function artNoteHTML() {
		var a = S.art;
		if (a.example) return '';
		var c = a.canvas, tiny = Math.max(c.width, c.height) < 600 ? ' ' + esc(T('The painting is small in this photo, so it will look blurry in the rooms. A closer photo looks sharper.')) : '';
		if (a.note) return esc(T('The size came with the picture.')) + tiny;
		if (a.straight) return nb(esc(a.framed ? T('On View cut your painting out of the photo, without the wall and the frame, and made it straight.') + ' ' + T('If it has a mat, type the size of the mat\'s outside edge.') : T('On View cut your painting out of the photo and made it straight.'))) + ' <button type="button" class="textbtn" data-act="unstraight">' + T('Use the whole photo instead') + '</button>' + tiny;
		if (a.str) return esc(T('Your photo is used as it is.')) + ' <button type="button" class="textbtn" data-act="restraight">' + T('Straighten it') + '</button>' + tiny;
		return esc(T('Your photo is used as it is.')) + tiny + ' ' + T('If there is wall around the painting in your photo, our free app {1} can cut it away first.', '<a class="textbtn" href="https://unfunded.ai/' + (LANG === 'es' ? 'es/' : '') + 'squared/" target="_blank" rel="noopener">Squared</a>');
	}
	function drawPaint() {
		var box = document.getElementById('paint'); if (!box || !S.art) return;
		var c = baseOf(S.art), f = fit(c.width, c.height, 900), p = scaled(c, c.width, c.height, f.w, f.h), tb = tablesOf(S.art);
		if (tb) { var pg = p.getContext('2d'), pdt = pg.getImageData(0, 0, f.w, f.h); SQ.applyTone(pdt.data, tb); pg.putImageData(pdt, 0, 0); }   // the colour as it is set, while the slider moves too
		box.classList.toggle('picking', !!S.pickTint);
		p.setAttribute('role', 'img'); p.setAttribute('aria-label', T('Your painting')); box.innerHTML = ''; box.appendChild(p);
	}
	/* the line above Pick a room: what is missing, a number that is not one, or a shape that does not match the photo */
	function sizeCheck() {
		var h = num(S.h), w = num(S.w);
		if (bad(S.h) || bad(S.w) || (S.thick === 'other' && bad(S.other))) return { stop: true, cls: 'bad', html: esc(whyBad(bad(S.h) ? S.h : bad(S.w) ? S.w : S.other, !bad(S.h) && !bad(S.w))), at: bad(S.h) ? 'h' : bad(S.w) ? 'w' : 'other' };
		if (!h || !w) return { stop: true, quiet: !S.tried, cls: 'bad', html: esc(!h && !w ? T('Type the height and the width of the painting.') : !h ? T('Type the height of the painting.') : T('Type the width of the painting.')), at: !h ? 'h' : 'w' };
		var a = S.art.canvas.width / S.art.canvas.height, t = w / h, off = Math.abs(Math.log(a / t)), flip = Math.abs(Math.log(a * t));
		if (off > Math.log(1.08) && flip < Math.log(1.08)) {
			var fine = window.matchMedia && window.matchMedia('(min-width:981px) and (hover:hover) and (pointer:fine)').matches;   // a mouse: a word in the sentence; a finger: a full button
			return { cls: 'warn', html: esc(T('In the photo the painting is {1}, but the size you typed is {2}.', a > 1 ? T('wider than tall') : T('taller than wide'), t > 1 ? T('wider than tall') : T('taller than wide'))) +
				(fine ? ' <button type="button" class="textbtn" data-act="swap">' + T('Swap height and width') + '</button>' : ''), chip: !fine };
		}
		if (off > Math.log(1.08)) return { cls: 'warn', html: esc(T('That size is a different shape from the painting in the photo. Check the numbers. On View shows the painting at the size you typed.')) };
		return { cls: '', html: '' };
	}
	function sizeMsg() {
		var box = document.getElementById('sizemsg'); if (!box) return;
		var c = sizeCheck();
		['h', 'w', 'other'].forEach(function (f) { var el = app.querySelector('[data-f="' + f + '"]'); if (el) el.setAttribute('aria-invalid', String(bad(S[f]))); });
		box.innerHTML = c.html && !c.quiet ? '<p class="msg ' + c.cls + '"' + (c.cls === 'bad' ? ' role="alert"' : '') + '>' + c.html + '</p>' +
			(c.chip ? '<button type="button" class="chip swap" data-act="swap">' + T('Swap height and width') + '</button>' : '') : '';
		return c;
	}

	/* the painting in a room */
	function roomScreen() {
		return '<section class="work"><div class="stage-col' + (S.framing ? ' framing' : '') + '" id="stagecol">' + stageColHTML() + '</div>' +
		'<div class="side">' +
			'<div class="mine"><div class="mine-row"><img src="' + S.art.thumb + '" alt=""><div><span>' + T('Your painting') + '</span><b>' + esc(sizeText()) + '</b></div></div>' +
				'<div class="tools"><button type="button" class="chip" data-act="size">' + T('Change size') + '</button><button type="button" class="chip" data-act="add">' + T('Change painting') + '</button></div></div>' +
			(S.framing && !narrow() ? trayHTML() : '') +
			'<div class="rooms"' + (S.framing && !narrow() ? ' hidden' : '') + '><div class="rooms-head"><h2>' + T('Pick a room') + '</h2><p class="small">' + T('Each room already shows your painting. Choose one to see it big.') + '</p></div>' +
				ownHTML() + catsHTML() + '<div id="shelf">' + shelfHTML() + '</div></div>' +
		'</div></section>';
	}
	function stageColHTML() {
		if (S.framing) return '<div class="room-pic wait" id="view"></div><p class="msg" id="line">' + lineHTML() + '</p>' + (narrow() ? trayHTML() : '');   // picking a frame: the room stays in view; the tray is under it on a phone and beside it on a computer
		return '<div class="room-pic wait" id="view"></div>' + sizeHTML() + shapesHTML() + frameCtlHTML() +
			'<p class="msg" id="line">' + lineHTML() + '</p>' +
			'<div class="savebar' + (holdSave() ? ' hold' : '') + '" id="savebar">' + saveHTML() + '</div>' +
			(S.room === 'own' ? '<p class="own-line">' + (S.own && S.own.byEye ? T('Your own wall, sized by eye.') + ' <button type="button" class="textbtn" data-act="measure">' + T('Measure it for the exact size') + '</button>'
				: T('Your own wall, measured with the two dots.') + ' <button type="button" class="textbtn" data-act="measure">' + T('Measure again') + '</button>') + '</p>' : '');
	}
	function lineHTML() {
		var r = curRoom(); if (!r) return '';
		if (S.line) return esc(S.line.text) + (S.line.undo ? undoBtn('lineundo') : '');
		if (!r.json) return esc(T('Opening the room…'));
		if (tooBig(r)) return tooBigHTML(r);
		var k = at(r.id).k;
		if (r.byEye) return '';                                                      // sized by eye: there is no real size to compare with
		if (Math.abs(k - 1) > 0.004) { var aa = at(r.id); return esc(pullText(k) + (aa.full ? ' ' + T('This wall has no room to make it bigger.') : aa.cap === 'max' ? ' ' + T('It cannot get any bigger.') : aa.cap === 'min' ? ' ' + T('It cannot get any smaller.') : '')) + backBtn(); }
		return '';                                                                   // nothing to say: the line stays out of sight
	}
	function setLine(text, undo) { S.line = text == null ? null : { text: text, undo: !!undo }; var el = document.getElementById('line'); if (el) { el.innerHTML = lineHTML(); el.classList.remove('bad'); } }
	function saveHTML() {
		var r = curRoom(); if (r && r.json && tooBig(r)) return '';
		var btn = S.pending ? '<button type="button" class="btn go" data-act="hand">' + T('Ready. Tap to save it') + '</button>' : flashOn() ? '<button type="button" class="btn go saved" data-act="save">' + OK_MARK + T('Saved') + '</button>' : '<button type="button" class="btn go" data-act="save"' + (S.busy ? ' aria-disabled="true"' : '') + '>' + T('Save the picture') + '</button>';
		var words = S.saveNote ? '<span class="msg' + (S.saveBad ? ' bad' : '') + '">' + esc(S.saveNote) + '</span>' : (TOUCH ? T('Saves to your phone. From there you can send it to anyone.') : T('Saves to your downloads. From there you can send it to anyone.'));
		return btn + '<p class="small" id="savenote">' + words + '</p>';
	}
	function holdSave() { var r = curRoom(); return !!(r && r.id !== 'own' && !r.json); }
	function refreshSave() { var b = document.getElementById('savebar'); if (b) { b.innerHTML = saveHTML(); b.classList.toggle('hold', holdSave()); } var sc = document.getElementById('sizectl'), rr = curRoom(); if (sc) { sc.classList.toggle('hold', holdSave()); sc.hidden = !!(rr && rr.json && tooBig(rr)); } var fc = document.getElementById('framectl'); if (fc) fc.classList.toggle('hold', holdSave()); app.classList.toggle('busy', !!S.busy); }
	var OK_MARK = '<svg class="ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
	function picSig() { var a = S.at[S.room] || {}; return [S.ver, S.room, a.k, JSON.stringify(a.pos), S.h, S.w, S.unit, frameSig()].join('|'); }   // what the saved picture shows
	function savedFlash() {                                                     // the Save button itself says it is saved, for a moment: where the finger and the eyes are
		S.flash = true; S.flashSig = picSig(); refreshSave(); say(T('Saved'));
		clearTimeout(savedFlash.t); savedFlash.t = setTimeout(endFlash, 2500);
	}
	function flashOn() { return !!S.flash && S.flashSig === picSig(); }          // moved, resized or another room: it no longer says Saved
	function endFlash() { if (!S.flash) return; S.flash = false; clearTimeout(savedFlash.t); refreshSave(); }
	function setSave(text, isBad) { S.saveNote = text; S.saveBad = !!isBad; refreshSave(); if (text) say(text); }
	function sceneOf(id) { return id === 'own' ? 'own' : R[id] ? R[id].scene : id; }
	function variants(sc) { return ROOMS.filter(function (r) { return R[r.id].scene === sc; }).map(function (r) { return r.id; }); }
	function tileRoom(sc) { var p = S.pick[sc]; return p && R[p] ? p : variants(sc)[0]; }
	var CATS = [['living', 'Living rooms'], ['bedroom', 'Bedrooms'], ['dining', 'Dining rooms'], ['office', 'Home offices'], ['cafe', 'Cafés'], ['gallery', 'Galleries'], ['studio', 'Art studios'], ['close', 'Up close']];
	var OFFICE = { study: 1, 'walnut-study': 1, 'home-office': 1, 'reading-nook': 1 };
	function catOf(id) { var r = R[id]; if (!r) return 'living'; r = R[variants(r.scene)[0]] || r; return OFFICE[r.scene] || r.kind === 'study' ? 'office' : r.kind === 'living' || !r.kind ? 'living' : r.kind; }   // one kind per scene: its first room's
	function curCat() { if (!S.cat) S.cat = S.room && S.room !== 'own' ? catOf(S.room) : 'living'; return S.cat; }
	function ownHTML() {
		return '<button type="button" class="rm own-card" data-room="own" aria-current="' + (S.room === 'own') + '">' + (S.own ? '<canvas aria-hidden="true"></canvas>' : '<span class="ph" aria-hidden="true">+</span>') +
			'<span class="own-words"><b>' + T('Your own wall') + '</b><span>' + T('Use a photo of a wall in your home') + '</span></span></button>';
	}
	function catsHTML() {
		var have = {}; ROOMS.forEach(function (r) { have[catOf(r.id)] = 1; });
		return '<div class="cats" role="group" aria-label="' + esc(T('Kind of room')) + '">' + CATS.filter(function (c) { return have[c[0]]; }).map(function (c) {
			return '<button type="button" class="chip" data-cat="' + c[0] + '" aria-pressed="' + (curCat() === c[0]) + '">' + T(c[1]) + '</button>';
		}).join('') + '</div>';
	}
	function shelfHTML() {
		var seen = {}, list = [], cur = sceneOf(S.room), cat = curCat();
		ROOMS.forEach(function (r) { var sc = R[r.id].scene; if (seen[sc]) return; seen[sc] = 1; if (catOf(r.id) === cat) list.push(sc); });
		return '<section class="shelf" aria-label="' + esc(T((CATS.filter(function (c) { return c[0] === cat; })[0] || CATS[0])[1])) + '"><div class="shelf-head"><span class="shelf-count">' + (list.length === 1 ? T('1 room') : T('{1} rooms', list.length)) + '</span></div>' +
			'<div class="shelf-box">' + list.map(function (sc) {
				var id = tileRoom(sc);
				return '<button type="button" class="rm" data-room="' + id + '" data-scene="' + esc(sc) + '" aria-current="' + (cur === sc) + '"><canvas aria-hidden="true"' + (R[id].kind === 'close' ? ' style="aspect-ratio:' + R[id].pw + '/' + R[id].ph + '"' : '') + '></canvas><span>' + esc(roomName(R[id])) + '</span></button>';
			}).join('') + '</div></section>';
	}
	function refreshShelf() {                                                     // another kind of room: only the box of rooms changes, from its top
		var box = document.getElementById('shelf'); if (!box) return;
		if (io) { io.disconnect(); io = null; }
		box.innerHTML = shelfHTML();
		Array.prototype.forEach.call(app.querySelectorAll('[data-cat]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.cat === curCat())); });
		watchTiles();
	}
	/* a room that comes in several shapes: a row of small buttons under it, from the widest to the tallest */
	function shapesHTML() {
		var r = curRoom(); if (!r || r.id === 'own') return '';
		var vs = variants(r.scene); if (vs.length < 2) return '';
		vs = vs.slice().sort(function (a, b) { return R[b].pw / R[b].ph - R[a].pw / R[a].ph; });
		return '<div class="ctl"><p class="ctl-label" id="shapelbl">' + T('Shape of the room picture') + '</p><div class="shape-row" role="group" aria-labelledby="shapelbl">' + vs.map(function (id) {
			var q = R[id].pw / R[id].ph, w = q >= 1 ? 18 : Math.round(18 * q), h = q >= 1 ? Math.round(18 / q) : 18, f = formatOf(q);
			return '<button type="button" class="chip" data-shape="' + id + '" aria-pressed="' + (id === r.id) + '" aria-label="' + esc(T('{1} by {2} picture', f[0], f[1])) + '"><i class="sh" aria-hidden="true" style="width:' + w + 'px;height:' + h + 'px"></i>' + f[0] + ':' + f[1] + '</button>';
		}).join('') + '</div></div>';
	}

	/* the painting a little smaller or bigger, for a room whose measure looks off: two plain buttons under the room */
	function sizeHTML() {
		var r = curRoom(); if (!r) return '';
		return '<div class="ctl' + (holdSave() ? ' hold' : '') + '" id="sizectl"' + (r.json && tooBig(r) ? ' hidden' : '') + '><p class="ctl-label" id="sizelbl">' + T('Looks too big or too small in this room?') + '</p>' +
			'<div class="size-row" role="group" aria-labelledby="sizelbl">' +
			'<button type="button" class="chip" data-size="-1"><svg class="pm" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10"/></svg>' + T('Painting smaller') + '</button>' +
			'<button type="button" class="chip" data-size="1"><svg class="pm" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10"/></svg>' + T('Painting bigger') + '</button></div>' +
			'<p class="ctl-note">' + esc(T('Only the picture changes. Your painting stays {1}.', sizeText().replace(/ /g, '\u00A0'))) + '</p></div>';
	}
	/* ---------- the frame ---------- */
	var FKIND = { floater: 'Floater', classic: 'Classic', metal: 'Metal', gold: 'Gold and silver', period: 'Period' }, FWIDE = { floater: 8, classic: 10, metal: 8, gold: 12, period: 13 };   // how many inches of wall a sample shows
	var FRAC = { '0.125': '1/8', '0.25': '1/4', '0.375': '3/8', '0.4375': '7/16', '0.75': '3/4', '1.25': '1 1/4', '1.5': '1 1/2', '2': '2', '2.25': '2 1/4', '2.75': '2 3/4', '3': '3', '3.5': '3 1/2' };
	function widthText(inches) { return S.unit === 'cm' ? String(Math.round(inches * 25.4) / 10) + ' cm' : (FRAC[String(inches)] || fmt(inches)) + ' ' + T('in'); }
	var PM = function (plus) { return '<svg class="pm" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10' + (plus ? 'M8 3v10' : '') + '"/></svg>'; };
	var FSAY = { floater: 'The painting sits inside the frame, with a small gap round it. Galleries use these most.', classic: 'A plain flat frame that sits on the edge of the painting.', metal: 'A slim metal frame.', gold: 'Wide frames with a raised edge, in gold or silver leaf. Thin gold and silver frames are under Floater, Classic and Metal.', period: 'Frames from art history, for older paintings.' };   // one plain line under the kinds: what the chosen kind is
	function frameLine() { var f = frameSpec(); return f ? T('Frame: {1}', [T(FKIND[f.kind]), T(f.name), T('{1} wide', widthText(f.widths[S.frame.step]))].join(' · ')) : ''; }
	/* under the size buttons: one plain question, or what is on with Change and Remove */
	function frameCtlHTML() {
		var r = curRoom(); if (!r || !OVF) return '';
		var hold = holdSave() ? ' hold' : '';
		if (!frameSpec() && tooBig(r)) return '';                                  // this wall cannot hold the painting, so there is nothing here to frame
		if (!frameSpec()) return '<div class="ctl' + hold + '" id="framectl"><div class="frame-ask"><button type="button" class="chip" data-act="frame">' + T('Frame your painting?') + (kept.framed ? '' : '<span class="new">' + T('New') + '</span>') + '</button></div></div>';
		return '<div class="ctl' + hold + '" id="framectl"><p class="ctl-label" id="framelbl">' + esc(frameLine()) + '</p><div class="size-row" role="group" aria-labelledby="framelbl">' +
			'<button type="button" class="chip" data-act="frame">' + T('Change frame') + '</button><button type="button" class="chip" data-act="fnone">' + T('Remove frame') + '</button></div></div>';
	}
	function trayStep(kind) {                                                    // the width the tray shows for a kind: the one on the painting, else the one last tapped, else the kind's usual one
		var on = frameSpec(); if (on && on.kind === kind) return S.frame.step;
		return S.fsteps[kind] != null ? S.fsteps[kind] : OVF.home(OVF.list(kind)[0]);
	}
	function trayWideHTML(kind) {                                                // every frame of a kind comes in the same widths
		var st = trayStep(kind);
		return '<div class="fwide" id="fwide"><p class="ctl-label" id="fwidelbl">' + T('How wide') + '</p><div class="fwidths" role="group" aria-labelledby="fwidelbl">' + OVF.list(kind)[0].widths.map(function (w, i) {
			return '<button type="button" class="chip" data-fstep="' + i + '" aria-pressed="' + (i === st) + '">' + esc(widthText(w)) + '</button>'; }).join('') + '</div></div>';
	}
	function refreshWide() { var el = document.getElementById('fwide'); if (el) el.outerHTML = trayWideHTML(S.fkind || 'floater'); }
	/* the tray works like picking a room: the kinds as buttons, then small pictures to tap, each a corner of this painting in that frame */
	function trayHTML() {
		var kind = S.fkind || 'floater', cur = S.frame ? S.frame.id : '';
		return '<div class="tray" id="tray"><div class="tray-head"><h2>' + T('Frame your painting') + '</h2><button type="button" class="chip" data-act="fdone">' + T('Done') + '</button></div>' +
			'<div class="cats fkinds" role="group" aria-label="' + esc(T('Kind of frame')) + '">' + OVF.kinds.map(function (k) { return '<button type="button" class="chip" data-fkind="' + k + '" aria-pressed="' + (k === kind) + '">' + T(FKIND[k]) + '</button>'; }).join('') + '</div>' +
			'<p class="ctl-note" id="fsay">' + esc(T(FSAY[kind])) + '</p>' + trayWideHTML(kind) +
			'<div class="frame-box" id="framebox">' + [{ id: '', name: 'No frame' }].concat(OVF.list(kind)).map(function (f) {
				return '<button type="button" class="fr" data-frame="' + f.id + '" aria-current="' + (!!f.id && f.id === cur) + '"><canvas aria-hidden="true"></canvas><span>' + esc(T(f.name)) + '</span></button>';
			}).join('') + '</div></div>';
	}
	function drawSamples() {                                                     // each sample: the upper left corner of this painting in that frame, all at the same closeness
		var box = document.getElementById('framebox'); if (!box || !S.art) return;
		var kind = S.fkind || 'floater', dpr = Math.min(window.devicePixelRatio || 1, 2), wIn = toM(num(S.w)) / IN, hIn = toM(num(S.h)) / IN, on = frameSpec();
		Array.prototype.forEach.call(box.querySelectorAll('.fr'), function (b) {
			var c = b.querySelector('canvas'), f = OVF.get(b.dataset.frame), w = Math.max(40, Math.round((c.clientWidth || 100) * dpr)), h = Math.round(w * 3 / 4);
			var step = f ? trayStep(kind) : 0;                                       // the samples are drawn at the width chosen above them
			var sm = OVF.sample(S.art, wIn, hIn, f, step, w, h, FWIDE[kind]); c.width = w; c.height = h; c.getContext('2d').drawImage(sm, 0, 0);
		});
	}
	function rebuildCol() {                                                      // what is under the room changed: the column is laid out again and the room drawn to fit
		var col = document.getElementById('stagecol'); if (!col) return;
		hdr(); col.classList.toggle('framing', !!S.framing); col.innerHTML = stageColHTML();
		var side = app.querySelector('.side'), old = document.getElementById('tray'), rooms = app.querySelector('.rooms'), wide = S.framing && !narrow();
		if (old && old.parentNode === side) old.remove();
		if (wide && side && rooms) rooms.insertAdjacentHTML('beforebegin', trayHTML());          // beside the room, in the place of the rooms, which come back with Done
		if (rooms) rooms.hidden = wide;
		buildView();
		if (rooms && !wide) { fitShelf(); showCurrent(false); }
	}
	/* A frame goes on, changes or comes off. The painting stays where the person put it; a painting nobody moved finds its own place
	   again with the frame's edge counted in. Taking the frame off puts it back exactly where it was. */
	function setFrame(f) {
		S.frame = f; keep('frame', f); S.pending = null; S.saveNote = '';
		Object.keys(S.at).forEach(function (id) {
			var a = S.at[id], r = id === 'own' ? S.own : R[id]; if (!a || !a.pos || !r || !r.json) return;
			a.full = false; a.cap = null;
			if (!a.own && a.k === 1) { a.pos = null; a.bare = null; a.before = null; return; }
			var base = a.bare || a.pos;
			if (!f) { a.pos = base; a.bare = null; } else { a.bare = { x: base.x, z: base.z }; a.pos = clampPos(r, sizeOf(id), base); }
		});
		S.undo = null; S.line = null;                                               // an Undo from before (a move, a pull) no longer fits the painting as it hangs now
		var ln = document.getElementById('line'); if (ln) { ln.innerHTML = lineHTML(); ln.classList.remove('bad'); }
		if (V) full();
		refreshSave();
		Array.prototype.forEach.call(app.querySelectorAll('.rm[data-room] canvas'), function (c) { if (c.dataset.key) drawTile(c.parentNode.dataset.room); });   // the small rooms already drawn; the others are drawn as they come into view
		if (S.own) drawTile('own');
		say(f ? frameLine() : T('No frame'));
	}
	function pickFrame(id) {
		var f = OVF.get(id), was = frameSpec(), before = S.frame ? { id: S.frame.id, step: S.frame.step } : null;
		setFrame(f ? { id: id, step: trayStep(f.kind) } : null);
		if (!f && before) { S.undo = { kind: 'frame', frame: before }; setLine(T('The frame is off.'), true); }   // Undo puts it back

		var box = document.getElementById('framebox'); if (box) Array.prototype.forEach.call(box.querySelectorAll('.fr'), function (b) { b.setAttribute('aria-current', String(!!id && b.dataset.frame === id)); });
		if (!S.framing) rebuildCol();
	}
	function stepFrame(d) {
		var f = frameSpec(); if (!f) return;
		var st = clamp(S.frame.step + d, 0, f.widths.length - 1); if (st === S.frame.step) return;
		setFrame({ id: S.frame.id, step: st });
		if (S.framing) { refreshWide(); drawSamples(); }
		else rebuildCol();
	}
	function pickWide(i) {                                                       // a width tapped in the tray: the pictures show it, and a frame of this kind that is on takes it
		var kind = S.fkind || 'floater', on = frameSpec();
		if (trayStep(kind) === i) return;
		S.fsteps[kind] = i;
		if (on && on.kind === kind) setFrame({ id: S.frame.id, step: i });
		refreshWide(); drawSamples(); refocus('[data-fstep="' + i + '"]');
	}
	function sizeStep(d) {                                                        // one tap: 5 % smaller or bigger, from its middle, never another shape (2 % could not be seen on a phone)
		var r = curRoom(); if (!r || !r.json || !V || V.r !== r || S.busy || tooBig(r)) return;
		var real = hung(), a = at(r.id), p = posOf(r), lim = pullLimits(r, real), want = Math.round((a.k + d * (r.byEye ? 0.1 : 0.05)) * 100) / 100;
		a.full = false; a.cap = null;
		if (d > 0 && want > lim.max + 1e-9) { if (lim.max < 1.2) a.full = true; else a.cap = 'max'; }
		if (d < 0 && want < lim.min - 1e-9) a.cap = 'min';
		setK(r, clamp(want, lim.min, lim.max), { x: p.x, z: p.z }, 0, 0);
		setLine(a.full && a.k === 1 ? T('This wall has no room to make it bigger.') : null); redraw();
		clearTimeout(sizeStep.t); sizeStep.t = setTimeout(function () { drawTile(r.id); }, 900);
		say(r.byEye ? T(d > 0 ? 'Painting bigger' : 'Painting smaller') : a.k === 1 ? T('Real size.') : pullText(a.k));
	}
	function formatOf(q) {                                                       // a picture's shape as photographers say it: 3:2, 4:3, 3:4, 2:3
		var best = [4, 3], d = 9;
		[[16, 9], [3, 2], [4, 3], [5, 4], [1, 1], [4, 5], [3, 4], [2, 3], [9, 16]].forEach(function (p) { var e = Math.abs(Math.log(q * p[1] / p[0])); if (e < d) { d = e; best = p; } });
		return best;
	}

	/* ---------- the room, big ---------- */
	function buildView() {
		var el = document.getElementById('view'), r = curRoom(); if (!el || !r) return;
		drawSamples();
		var job = r.id === 'own' ? Promise.resolve(r) : bits(r.id);
		job.then(function () {
			if (curRoom() !== r || !document.body.contains(el)) return;
			makeView(el, r);
			var ln = document.getElementById('line'); if (ln && !S.line) ln.innerHTML = lineHTML();
			refreshSave();                                                       // the room is known now: a painting too big for it has nothing to save
			if (r.id !== 'own' && !r.big) big(r.id).then(function () { if (V && V.r === r) { drawBase(); full(); } }, function () {});
		}, function () {
			if (curRoom() !== r) return;
			var ln = document.getElementById('line'); if (ln) { ln.textContent = T('This room could not be opened. Check your internet connection, then tap the room again.'); ln.classList.add('bad'); }
		});
	}
	function makeView(el, r) {
		el.style.width = ''; el.style.justifySelf = '';
		var cam = r.cam, cssW = el.clientWidth || 600, dpr = Math.min(window.devicePixelRatio || 1, 2), maxH = Math.max(300, window.innerHeight - 220);
		if (!narrow() && el.parentNode) {                                         // on a computer a tall room leaves room for everything under it, so Save stays in view
			var col = el.parentNode, rest = 0, gap = parseFloat(getComputedStyle(col).rowGap) || 0;
			Array.prototype.forEach.call(col.children, function (x) { if (x !== el && x.offsetHeight) rest += x.offsetHeight + gap; });
			maxH = Math.max(300, window.innerHeight - 100 - rest);
		}
		if (cssW * cam.H / cam.W > maxH && cam.H > cam.W) { cssW = Math.round(maxH * cam.W / cam.H); el.style.width = cssW + 'px'; el.style.justifySelf = 'start'; }   // left, in line with the text under it
		var cw = Math.max(1, Math.round(cssW * dpr)), ch = Math.max(1, Math.round(cw * cam.H / cam.W));
		el.innerHTML = '';
		var c = canvasOf(cw, ch); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Your painting in {1}, at its real size', roomName(r)));
		el.appendChild(c);
		var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('class', 'guide'); svg.setAttribute('aria-hidden', 'true');
		var under = document.createElementNS(ns, 'line'), line = document.createElementNS(ns, 'line');
		under.setAttribute('stroke', 'rgba(0,0,0,.45)'); under.setAttribute('stroke-width', '3.5'); line.setAttribute('stroke', '#fff'); line.setAttribute('stroke-width', '1.5');
		svg.appendChild(under); svg.appendChild(line); svg.style.display = 'none'; el.appendChild(svg);
		var grab = document.createElement('button'); grab.type = 'button'; grab.className = 'grab';
		el.classList.remove('sel'); grab.setAttribute('aria-label', TOUCH ? T('Your painting. Drag it to move it.') : T('Your painting. Drag it, or move it with the arrow keys.'));
		el.appendChild(grab);
		var hint = document.createElement('span'); hint.className = 'movehint' + (S.hinted ? '' : ' pulse'); hint.setAttribute('aria-hidden', 'true');   // on the painting until it is first moved: it can be moved
		hint.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>' + esc(T('Drag to move'));
		hint.hidden = !!S.moved; S.hinted = true;
		hint.addEventListener('pointerdown', function (e) { startMove(e); });
		el.appendChild(hint);
		var dots = [0, 1, 2, 3].map(function (i) {
			var d = document.createElement('button'); d.type = 'button'; d.className = 'dot corner'; d.dataset.c = i;
			d.setAttribute('aria-label', T('Corner of the painting. Drag it to show the painting a little bigger or smaller.'));
			el.appendChild(d);
			d.addEventListener('pointerdown', function (e) { startPull(e, i); });
			d.addEventListener('keydown', function (e) { keyPull(e, i); });
			return d;
		});
		var base = canvasOf(cw, ch);
		V = { r: r, el: el, c: c, g: c.getContext('2d', { willReadFrequently: true }), base: base, bg: base.getContext('2d', { willReadFrequently: true }), cssW: cssW, scale: cw / cam.W, k: cssW / cam.W, touched: null, svg: svg, under: under, line: line, grab: grab, dots: dots, snap: false, raf: 0 };
		V.hint = hint;
		grab.addEventListener('pointerdown', startMove);
		c.addEventListener('pointerdown', function () { if (V && V.el.classList.contains('sel')) { V.el.classList.remove('sel'); if (S.line && !S.line.undo) setLine(null); } });
		grab.addEventListener('keydown', keyMove);
		drawBase(); full();
	}
	function drawBase() {
		var src = V.r.big || V.r.small; V.bg.imageSmoothingEnabled = true; V.bg.imageSmoothingQuality = 'high';
		V.bg.drawImage(src, 0, 0, V.base.width, V.base.height);
		V.el.classList.toggle('wait', !V.r.big);
	}
	function full() { V.g.drawImage(V.base, 0, 0); V.touched = tooBig(V.r) ? null : OV.render(V.g, V.r, S.art, sizeOf(V.r.id), posOf(V.r), V.scale, null, V.base, frameArg(V.r.id)); placeHandles(); }
	function redraw() {
		if (S.flash && !flashOn()) endFlash();
		if (!V || V.raf) return;
		V.raf = requestAnimationFrame(function () { if (!V) return; V.raf = 0; if (tooBig(V.r)) { full(); return; } V.touched = OV.render(V.g, V.r, S.art, sizeOf(V.r.id), posOf(V.r), V.scale, V.touched, V.base, frameArg(V.r.id)); placeHandles(); });
	}
	function placeHandles() {
		if (!V) return;
		var r = V.r, size = sizeOf(r.id), pos = posOf(r), k = V.k, q = OV.place(r.cam, size, pos), off = tooBig(r);
		V.grab.hidden = off;
		if (off) { V.dots.forEach(function (d) { d.hidden = true; }); V.svg.style.display = 'none'; if (V.hint) V.hint.hidden = true; return; }
		var pts = q.map(function (p) { return [(p[0] + 0.5) * k, (p[1] + 0.5) * k]; });
		var x0 = Math.min(pts[0][0], pts[3][0]), x1 = Math.max(pts[1][0], pts[2][0]), y0 = Math.min(pts[0][1], pts[1][1]), y1 = Math.max(pts[2][1], pts[3][1]);
		var gw = Math.max(44, x1 - x0), gh = Math.max(44, y1 - y0), g = V.grab.style;
		g.left = ((x0 + x1) / 2 - gw / 2) + 'px'; g.top = ((y0 + y1) / 2 - gh / 2) + 'px'; g.width = gw + 'px'; g.height = gh + 'px';
		if (V.hint) {                                                            // on the painting's top edge, so the painting itself stays in view; never outside the room picture
			V.hint.hidden = !!S.moved;
			var hw = V.hint.offsetWidth || 150, hh = V.hint.offsetHeight || 34, W = V.el.clientWidth, H = V.el.clientHeight;
			V.hint.style.left = Math.max(hw / 2 + 6, Math.min(W - hw / 2 - 6, (x0 + x1) / 2)) + 'px';
			V.hint.style.top = Math.max(hh / 2 + 6, Math.min(H - hh / 2 - 6, Math.min(pts[0][1], pts[1][1]))) + 'px';
		}
		// the four corners, a little outside the painting so its own corners stay in view; none on a painting too small to pull on the screen
		var out = 3, none = x1 - x0 < 28 || y1 - y0 < 28;
		V.dots.forEach(function (d, i) { var c = corner(i); d.style.left = (pts[i][0] + c.sx * out) + 'px'; d.style.top = (pts[i][1] - c.sz * out) + 'px'; d.hidden = none; });
		if (V.snap || V.keepGuide) {                                             // the fine line from the painting down to the middle of the furniture (or the floor)
			var hg = r.json.hang, low = hg.furniture_m != null ? hg.furniture_m : r.json.wall.z_from, a = r.cam.project(hg.x_m, 0, pos.z - size.h / 2), b = r.cam.project(hg.x_m, 0, low);
			[V.under, V.line].forEach(function (l) { l.setAttribute('x1', ((a[0] + 0.5) * k).toFixed(1)); l.setAttribute('y1', ((a[1] + 0.5) * k).toFixed(1)); l.setAttribute('x2', ((b[0] + 0.5) * k).toFixed(1)); l.setAttribute('y2', ((b[1] + 0.5) * k).toFixed(1)); });
			V.svg.style.display = '';
		} else V.svg.style.display = 'none';
	}
	function wallPpm(r, pos) { var a = r.cam.project(pos.x - 0.5, 0, pos.z), b = r.cam.project(pos.x + 0.5, 0, pos.z); return Math.abs(b[0] - a[0]) || 1; }   // room pixels per metre on the wall
	/* moving the painting along the wall, never off the free wall; near the middle of the furniture it settles there */
	function snapX(r, size, p) {
		if (r.id === 'own') return { p: p, snap: false };
		var x = r.json.hang.x_m, q = clampPos(r, size, { x: x, z: p.z });
		if (Math.abs(p.x - x) * wallPpm(r, p) * V.k < 10 && Math.abs(q.x - x) < 1e-6) return { p: q, snap: true };
		return { p: p, snap: false };
	}
	function startMove(e) {
		if (S.busy || !V || (e.button && e.button > 0)) return;
		var r = V.r, size = sizeOf(r.id);
		if (tooBig(r)) { setLine(tooBigText(r)); return; }
		e.preventDefault();
		var from = { x: posOf(r).x, z: posOf(r).z }, sx = e.clientX, sy = e.clientY, id = e.pointerId, moved = false, wasSnap = false, grab = V.grab, view = V, want = null;
		var c0 = r.cam.project(from.x, 0, from.z);
		grab.classList.add('on'); try { grab.setPointerCapture(id); } catch (x) {}
		try { grab.focus({ preventScroll: true }); } catch (x) {}
		S.pending = null; if (S.saveNote) { S.saveNote = ''; refreshSave(); }
		function mv(ev) {
			if (ev.pointerId !== id || V !== view) return;
			if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 3) return;
			if (!moved) { S.moved = true; if (V.hint) V.hint.hidden = true; }       // they found it: the label on the painting goes for good
			moved = true;
			var w = r.cam.onWall(c0[0] + (ev.clientX - sx) / V.k, c0[1] + (ev.clientY - sy) / V.k), s = snapX(r, size, clampPos(r, size, { x: w[0], z: w[1] }));
			at(r.id).pos = s.p; at(r.id).own = true; at(r.id).bare = null; V.snap = s.snap;
			if (s.snap !== wasSnap) wasSnap = s.snap;
			want = w;                                                            // where the finger is, even where the painting cannot follow
			redraw();
		}
		function end(cancel) {
			grab.classList.remove('on');
			if (!cancel && !moved && V === view && !V.dots[0].hidden) {          // a tap on the painting: its corners appear, and what they are for
				V.el.classList.add('sel'); setLine(T('Drag one of the dots to make it a little bigger or smaller.'));
			}
			grab.removeEventListener('pointermove', mv); grab.removeEventListener('pointerup', up); grab.removeEventListener('pointercancel', cancelled); grab.removeEventListener('pointerdown', second, true);
			if (V !== view) return;
			if (cancel) { at(r.id).pos = from; V.snap = false; setLine(null); redraw(); return; }
			if (moved) {
				var aa = at(r.id); aa.before = null; aa.full = false; aa.cap = null;
				var stop = stopText(r, want, posOf(r)), same = Math.abs(posOf(r).x - from.x) < 1e-4 && Math.abs(posOf(r).z - from.z) < 1e-4;
				if (!same) S.undo = { kind: 'move', room: r.id, pos: from };
				setLine(stop || T('Moved.'), !same); drawTile(r.id);
				if (V.snap) { V.keepGuide = true; clearTimeout(V.guideT); V.guideT = setTimeout(function () { if (V === view) { V.keepGuide = false; placeHandles(); } }, 1600); }   // the fine line stays a moment, then goes
			}
			V.snap = false; placeHandles();
		}
		function up(ev) { if (ev.pointerId === id) end(false); }
		function cancelled(ev) { if (ev.pointerId === id) end(true); }     // the browser took over (two fingers zoom the page): the painting goes back
		function second(ev) { if (ev.pointerId !== id) end(true); }
		grab.addEventListener('pointermove', mv); grab.addEventListener('pointerup', up); grab.addEventListener('pointercancel', cancelled);
		grab.addEventListener('pointerdown', second, true);
	}
	function keyMove(e) {
		var dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dz = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
		if (!dx && !dz || !V || S.busy) return;
		e.preventDefault();
		var r = V.r, size = sizeOf(r.id), p = posOf(r), step = e.shiftKey ? 0.1 : 0.01;
		if (tooBig(r)) { setLine(tooBigText(r)); return; }
		var np = clampPos(r, size, { x: p.x + dx * step, z: p.z + dz * step });
		if (Math.abs(np.x - p.x) < 1e-9 && Math.abs(np.z - p.z) < 1e-9) return;
		if (!S.undo || S.undo.kind !== 'move' || S.undo.room !== r.id || !keyMove.on) S.undo = { kind: 'move', room: r.id, pos: { x: p.x, z: p.z } };
		at(r.id).full = false; at(r.id).cap = null;
		at(r.id).pos = np; at(r.id).before = null; at(r.id).own = true; at(r.id).bare = null;
		S.moved = true; if (V.hint) V.hint.hidden = true;
		keyMove.on = true; clearTimeout(keyMove.t); keyMove.t = setTimeout(function () { keyMove.on = false; drawTile(r.id); }, 900);
		setLine(T('Moved.'), true); redraw();
	}
	/* pulling a corner: the painting gets a little bigger or smaller, never another shape; the opposite corner stays where it is */
	function pullLimits(r, real) {
		var wl = r.json.wall, low = r.byEye ? 0.25 : 0.8, kmax = Math.min(r.byEye ? 4 : 1.2, (wl.x_to - wl.x_from) / real.w, (wl.z_to - wl.z_from) / real.h);
		return { min: low, max: Math.max(low, kmax) };      // by eye there is no real size to stay near
	}
	function setK(r, k, F, sx, sz) {
		var real = hung(), a = at(r.id);
		if (Math.abs(k - 1) < 0.008) k = 1;                                       // close to the real size: the real size
		if (k === 1 && a.before) { a.k = 1; a.pos = { x: a.before.x, z: a.before.z }; a.before = null; return 1; }   // back at its real size: back on its own spot
		if (a.k === 1 && k !== 1 && !a.before) a.before = { x: a.pos.x, z: a.pos.z };   // where it was at its real size, for Back to real size
		a.k = k; a.pos = clampPos(r, { w: real.w * k, h: real.h * k }, { x: F.x + sx * real.w * k / 2, z: F.z + sz * real.h * k / 2 });   // the opposite corner stays put, unless a wall is in the way
		return k;
	}
	function corner(i) { return { sx: i === 1 || i === 2 ? 1 : -1, sz: i === 0 || i === 1 ? 1 : -1 }; }
	function startPull(e, i) {
		if (S.busy || !V) return;
		e.preventDefault(); e.stopPropagation();
		var r = V.r, a = at(r.id), real = hung(), k0 = a.k, p0 = posOf(r), cs = corner(i), id = e.pointerId, dot = V.dots[i], view = V;
		var F = { x: p0.x - cs.sx * real.w * k0 / 2, z: p0.z - cs.sz * real.h * k0 / 2 }, lim = pullLimits(r, real);
		var q = OV.place(r.cam, sizeOf(r.id), p0)[i], box = V.el.getBoundingClientRect();
		var offX = e.clientX - (box.left + (q[0] + 0.5) * V.k), offY = e.clientY - (box.top + (q[1] + 0.5) * V.k), moved = false, sx0 = e.clientX, sy0 = e.clientY;
		dot.classList.add('on'); try { dot.setPointerCapture(id); } catch (x) {}
		try { dot.focus({ preventScroll: true }); } catch (x) {}
		S.pending = null; if (S.saveNote) { S.saveNote = ''; refreshSave(); }
		function mv(ev) {
			if (ev.pointerId !== id || V !== view) return;
			if (!moved && Math.hypot(ev.clientX - sx0, ev.clientY - sy0) < 6) return;
			moved = true; box = V.el.getBoundingClientRect();
			var P = r.cam.onWall((ev.clientX - offX - box.left) / V.k - 0.5, (ev.clientY - offY - box.top) / V.k - 0.5);
			var Dx = cs.sx * real.w, Dz = cs.sz * real.h, t = ((P[0] - F.x) * Dx + (P[1] - F.z) * Dz) / (Dx * Dx + Dz * Dz);
			var k = setK(r, clamp(t, lim.min, lim.max), F, cs.sx, cs.sz), full = t > lim.max + 0.01 && lim.max < 1.2;   // the wall has no room left to grow it
			a.full = full; a.cap = null;
			setLine(r.byEye ? (full ? T('This wall has no room to make it bigger.') : null) : k === 1 ? (full ? T('This wall has no room to make it bigger.') : T('Real size.')) : pullText(k) + (full ? ' ' + T('This wall has no room to make it bigger.') : '')); redraw();
		}
		function up(ev) {
			if (ev.pointerId !== id) return;
			dot.classList.remove('on'); dot.removeEventListener('pointermove', mv); dot.removeEventListener('pointerup', up); dot.removeEventListener('pointercancel', up);
			if (V !== view) return;
			if (moved) { S.undo = { kind: 'pull', room: r.id }; setLine(a.full && a.k === 1 ? T('This wall has no room to make it bigger.') : null); drawTile(r.id); }
		}
		dot.addEventListener('pointermove', mv); dot.addEventListener('pointerup', up); dot.addEventListener('pointercancel', up);
	}
	function keyPull(e, i) {
		var d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
		if (!d || !V || S.busy) return;
		e.preventDefault();
		var r = V.r, real = hung(), a = at(r.id), p = posOf(r), cs = corner(i), F = { x: p.x - cs.sx * real.w * a.k / 2, z: p.z - cs.sz * real.h * a.k / 2 }, lim = pullLimits(r, real);
		var want = Math.round((a.k + d * 0.01) * 100) / 100;
		setK(r, clamp(want, lim.min, lim.max), F, cs.sx, cs.sz); a.full = want > lim.max + 1e-9 && lim.max < 1.2; a.cap = null;
		setLine(a.full && a.k === 1 ? T('This wall has no room to make it bigger.') : null); redraw(); clearTimeout(keyPull.t); keyPull.t = setTimeout(function () { drawTile(r.id); }, 900);
	}
	function lineUndo() {
		var r = curRoom(); if (!r || !r.json) return;
		var u = S.undo, a = at(r.id);
		if (u && u.kind === 'frame') {                                             // the frame that was taken off goes back on
			S.undo = null; S.line = null; setFrame(u.frame);
			var bx = document.getElementById('framebox');
			if (S.framing && bx) { Array.prototype.forEach.call(bx.querySelectorAll('.fr'), function (b) { b.setAttribute('aria-current', String(b.dataset.frame === u.frame.id)); }); refreshWide(); drawSamples(); }
			else rebuildCol();
			return;
		}
		if (u && u.room === r.id && u.kind === 'move') a.pos = u.pos;
		else if (a.k !== 1) { var c = a.before || posOf(r); a.k = 1; a.pos = clampPos(r, sizeOf(r.id), { x: c.x, z: c.z }); }      // back to the real size, where it was before the pull
		a.before = null; a.full = false; a.cap = null;
		S.undo = null; setLine(null);
		if (V && V.r === r) redraw();
		drawTile(r.id); say(T('Done.'));
	}
	function openRoom(id) {
		if (id === 'own' && !S.own) { pickWall.value = ''; pickWall.click(); return; }
		if (!R[id] && id !== 'own') return;
		var same = S.room === id, sc = sceneOf(id);
		S.room = id; S.line = null; S.undo = null; S.pending = null; S.saveNote = '';
		if (id !== 'own') S.pick[sc] = id;
		Array.prototype.forEach.call(app.querySelectorAll('.rm'), function (b) {
			var bsc = b.dataset.scene || b.dataset.room; b.setAttribute('aria-current', String(bsc === sc));
			if (b.dataset.scene === sc && b.dataset.room !== id) { b.dataset.room = id; var cv = b.querySelector('canvas'); if (cv) cv.dataset.key = ''; drawTile(id); }
		});
		if (id !== 'own' && catOf(id) !== curCat()) { S.cat = catOf(id); refreshShelf(); }
		fitShelf(); showCurrent(true);
		if (!same) { var col = document.getElementById('stagecol'); if (col) col.innerHTML = stageColHTML(); buildView(); }
		if (narrow()) { var v = document.getElementById('view'); if (v) try { v.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { v.scrollIntoView(); } }
	}

	/* ---------- the rooms, small, each already showing the painting ---------- */
	function watchTiles() {
		var boxes = app.querySelectorAll('.shelf-box');
		fitShelf();
		if (S.own) drawTile('own');
		if (!('IntersectionObserver' in window)) { Array.prototype.forEach.call(app.querySelectorAll('.rm[data-room]'), function (b) { drawTile(b.dataset.room); }); return; }
		var inner = [], outer = new IntersectionObserver(function (es) {
			es.forEach(function (en) {
				if (!en.isIntersecting) return;
				outer.unobserve(en.target);
				var o = new IntersectionObserver(function (xs) { xs.forEach(function (x) { if (x.isIntersecting) drawTile(x.target.dataset.room); }); }, { root: en.target, rootMargin: '240px 0px' });
				Array.prototype.forEach.call(en.target.querySelectorAll('.rm[data-room]'), function (b) { o.observe(b); });
				inner.push(o);
			});
		}, { rootMargin: '300px 0px' });
		Array.prototype.forEach.call(boxes, function (box) { outer.observe(box); });
		io = { disconnect: function () { outer.disconnect(); inner.forEach(function (o) { o.disconnect(); }); } };
	}
	function calm() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
	function fitShelf() {                                                         // the box of rooms: three whole rows and the top of the next one; no inner scrolling when all fit
		var box = app.querySelector('.shelf-box'); if (!box) return;
		var rooms = box.querySelectorAll('.rm'), cols = getComputedStyle(box).gridTemplateColumns.split(' ').length, next = rooms[cols * 3], top = box.scrollTop;
		box.classList.toggle('more', !!next);
		box.style.maxHeight = box.style.marginRight = '';
		if (!next) return;
		var cut = function () { box.style.maxHeight = next.offsetTop + 30 + 'px'; };
		cut();
		var bar = box.offsetWidth - box.clientWidth;                              // a scrollbar that takes room sits outside, so the rooms stay in line with the buttons above
		if (bar) { box.style.marginRight = -(6 + bar) + 'px'; cut(); }
		box.scrollTop = top;
	}
	function showCurrent(smooth) {                                                // the chosen room in view in the box, without moving the page
		var box = app.querySelector('.shelf-box'), b = box && box.querySelector('.rm[aria-current="true"]'); if (!b) return;
		var t = b.offsetTop - 6, end = b.offsetTop + b.offsetHeight + 6, now = box.scrollTop;
		if (t >= now - 1 && end <= now + box.clientHeight + 1) return;
		box.scrollTo({ top: Math.max(0, t < now ? t : end - box.clientHeight), behavior: smooth && !calm() ? 'smooth' : 'auto' });
	}
	function drawTile(id) {
		var btn = app.querySelector('.rm[data-room="' + id + '"]'), c = btn && btn.querySelector('canvas'); if (!c || !S.art) return;
		var a = at(id), key = S.ver + ':' + S.art.id + ':' + a.k + ':' + (a.pos ? a.pos.x.toFixed(4) + ',' + a.pos.z.toFixed(4) : '-') + ':' + frameSig();
		if (c.dataset.key === key) return;
		c.dataset.key = key;
		var job = id === 'own' ? Promise.resolve(S.own) : bits(id);
		job.then(function (r) {
			if (!r || c.dataset.key !== key || !S.art) return;
			var sm = r.small, W = sm.width, H = sm.height, full = canvasOf(W, H), g = full.getContext('2d', { willReadFrequently: true });
			g.drawImage(sm, 0, 0, W, H);
			var scale = W / r.cam.W, size = sizeOf(id), pos = posOf(r), big = tooBig(r);
			if (!big) OV.render(g, r, S.art, size, pos, scale, null, full, frameArg(id));
			// a window of 4 by 3 round the painting, so a wide room never cuts it off
			var q = OV.place(r.cam, size, pos), cx = big ? W / 2 : ((q[0][0] + q[2][0]) / 2 + 0.5) * scale, cy = big ? H / 2 : ((q[0][1] + q[2][1]) / 2 + 0.5) * scale;
			var tw = Math.min(W, H * 4 / 3), th = tw * 3 / 4, x = clamp(cx - tw / 2, 0, W - tw), y = clamp(cy - th / 2, 0, H - th);
			if (R[id] && R[id].kind === 'close') { tw = W; th = H; x = 0; y = 0; }        // an up-close room is a tall picture: the whole of it is shown, in its own shape, so the room can be judged
			c.width = Math.round(tw); c.height = Math.round(th);
			var cg = c.getContext('2d'); cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = 'high'; cg.drawImage(full, x, y, tw, th, 0, 0, c.width, c.height);
			var tb = btn.querySelector('.too');
			if (big && !tb) { tb = document.createElement('span'); tb.className = 'too'; btn.appendChild(tb); }
			if (tb) { tb.textContent = T('Too big for this wall'); tb.hidden = !big; }
			btn.setAttribute('aria-label', big ? roomName(r) + ', ' + T('Too big for this wall') : roomName(r)); btn.classList.toggle('toobig', big);
		}, function () { c.dataset.key = ''; });
	}

	/* ---------- saving the picture ---------- */
	function fileName(r) {
		var n = String(S.art.name || '').replace(/\.[A-Za-z0-9]{2,5}$/, '');
		if (!n || /^(img|dsc|dscn|dscf|pxl|mvimg|photo|image|imagen|foto|screenshot|captura|scene|p\d|pic)[\s_-]*[\d_ -]*(\(\d+\))?$/i.test(n.trim()) || /^\d[\d_ -]*$/.test(n.trim())) n = T('Painting');
		return SQ.fileName(n, (r.id === 'own' ? T('on your wall') : T('in {1}', roomName(r))) + (S.frame ? ', ' + T('framed') : ''));
	}
	function save() {
		var r = curRoom();
		if (S.busy || !r || !r.json || tooBig(r) || Date.now() - S.lastDone < 1200) return;                 // a second press right after a save is a slip of the finger
		S.busy = true; S.pending = null; setSave(T('Making the picture…'), false);
		(r.id === 'own' ? Promise.resolve(r) : big(r.id)).then(tick).then(function () {
			var W = r.cam.W, H = r.cam.H, c = canvasOf(W, H), g = c.getContext('2d', { willReadFrequently: true });
			g.drawImage(r.big, 0, 0, W, H);
			OV.render(g, r, S.art, sizeOf(r.id), posOf(r), 1, null, c, frameArg(r.id));
			return toBlob(c, 0.92).then(function (b) { c.width = c.height = 1; if (!b) throw new Error('blob'); return bytes(b); });
		}).then(function (u8) {
			S.busy = false; S.lastDone = Date.now(); S.saveNote = ''; refreshSave();
			deliver({ name: fileName(r), data: u8 });
		}, function () { S.busy = false; setSave(T('That picture could not be made. This device may be short of memory. Close other apps and try again.'), true); });
	}
	function download(u8, name) {
		var url = URL.createObjectURL(new Blob([u8], { type: 'image/jpeg' })), a = document.createElement('a');
		a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
		setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 4000);
	}
	// unfunded.ai counts openings and saved pictures: the app asks for one empty address, and nothing about you or the painting is in it. A copy anywhere else counts nothing.
	function count(w) { try { if (!DEMO && self === top && /(^|\.)unfunded\.ai$/.test(location.hostname)) new Image().src = '/' + w; } catch (e) {} }
	function canHand(f) {
		if (!IOS || !navigator.canShare || !window.File) return false;
		try { return navigator.canShare({ files: [new File([f.data], f.name, { type: 'image/jpeg' })] }); } catch (e) { return false; }
	}
	function deliver(f) {
		count('count/on-view-picture');
		if (window.ON_VIEW_SAVE) {                                               // the Claude test copy saves through its own hook (a page there cannot start a download itself)
			Promise.resolve(window.ON_VIEW_SAVE(f)).then(function (r) { S.saveNote = r && r.shared ? '' : savedText(f.name); S.saveBad = false; savedFlash(); }, function (e) { setSave((e && e.onViewText) || T('That picture could not be saved. Try again.'), true); });
			return;
		}
		// iPhone and iPad: the share menu has "Save Image", which puts the picture in Photos. It has to open from a tap, so the button asks for one more.
		if (canHand(f)) { S.pending = f; S.saveNote = T('The picture is ready.'); S.saveBad = false; refreshSave(); say(S.saveNote); return; }
		download(f.data, f.name); S.saveNote = savedText(f.name); S.saveBad = false; savedFlash();
	}
	function savedText(n) { return TOUCH ? T('Saved “{1}”. You will find it in the Files app, under Downloads.', n) : T('Saved “{1}”. Look in your Downloads.', n); }
	function hand() {
		var f = S.pending; if (!f) return;
		navigator.share({ files: [new File([f.data], f.name, { type: 'image/jpeg' })] }).then(function () { S.pending = null; S.saveNote = ''; savedFlash(); }, function (e) {
			if (e && e.name === 'AbortError') return;
			S.pending = null; download(f.data, f.name); S.saveNote = IOS ? T('Saved. Look in the Files app, under Downloads.') : T('Saved. Look in your Downloads.'); S.saveBad = false; savedFlash();
		});
	}

	/* ---------- your own wall ---------- */
	function startWall(file) {
		if (!isPhoto(file)) { note(T('That file is not a photo.'), true); return; }
		if (S.busy) return;
		S.busy = true; note(T('Opening the photo…'), false);
		decode(file).then(function (src) {
			var n = dims(src); if (!n.w || !n.h) throw new Error('unreadable');
			var f = fit(n.w, n.h, KEEP), photo = scaled(src, n.w, n.h, f.w, f.h); release(src);     // drawn anew: the photo's place and date never reach a saved picture
			S.busy = false;
			var was = S.screen === 'wall' && S.wall ? S.wall : null;
			S.wall = { photo: photo, dots: [{ x: f.w * 0.3, y: f.h * 0.5 }, { x: f.w * 0.7, y: f.h * 0.5 }], len: was ? was.len : '', unit: was ? was.unit : S.unit, tried: false };
			if (was) { S.screen = 'wall'; render(); window.scrollTo(0, 0); }        // a new photo while measuring: keep measuring
			else hangWall(true);                                                    // no measuring first: the painting goes on the wall at once, sized by eye
		}).catch(function () { S.busy = false; note(unreadable(file.name), true); });
	}
	function wallScreen() {
		var w = S.wall, cm = w.unit === 'cm';
		return '<section class="work measure"><div class="stage-col">' +
			'<div class="stage-panel"><div class="stage" id="stage"></div></div>' +
		'</div><div class="side"><div class="size-card fields">' +
			'<h2>' + T('Measure your wall') + '</h2>' +
			'<p class="small">' + T('Put the two dots on the two ends of something on your wall that you know the length of, like a bed, a sofa or a cabinet. Then type that length.') + ' ' + T('No tape measure? Put the dots on the top and the bottom of a door: most inside doors are {1} tall.', cm ? '203 cm' : '80 ' + T('in')) + '</p>' +
			'<label class="len"><span>' + T('Length between the two dots') + '</span><span class="unit-box"><input class="field" data-f="len" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="' + esc(w.len) + '" aria-invalid="' + bad(w.len) + '"><i aria-hidden="true">' + unitWord(w.unit) + '</i></span></label>' +
			'<div class="seg" role="group" aria-label="' + esc(T('Unit')) + '"><button type="button" data-wunit="in" aria-pressed="' + !cm + '">' + T('inches') + '</button><button type="button" data-wunit="cm" aria-pressed="' + cm + '">' + T('centimeters') + '</button></div>' +
			'<p class="msg" id="wallmsg" aria-live="polite"></p>' +
			'<button type="button" class="btn go" data-act="usewall">' + T('Hang the painting here') + '</button>' +
			'<div class="tools"><button type="button" class="chip" data-act="wallphoto">' + T('Change the photo') + '</button><button type="button" class="chip" data-act="wallback">' + T('Back to the rooms') + '</button></div>' +
			'<p class="small">' + T('Take the photo straight in front of the wall. It never leaves this device.') + '</p>' +
		'</div></div></section>';
	}
	function buildMeasure() {
		var el = document.getElementById('stage'); if (!el || !S.wall) return;
		var panel = el.parentNode, ph = S.wall.photo, pw = ph.width, phh = ph.height;
		el.style.width = '0px'; el.style.height = '0px';
		var wide = window.innerWidth > 980, cs = getComputedStyle(panel);
		var availW = panel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
		var maxH = wide ? Math.max(260, Math.min(window.innerHeight - 280, 680)) : Math.max(240, Math.min(window.innerHeight * 0.58, 620));
		var k = Math.min(availW / pw, maxH / phh), dw = Math.max(1, Math.round(pw * k)), dh = Math.max(1, Math.round(phh * k));
		var dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.min(pw, Math.round(dw * dpr)), ch = Math.min(phh, Math.round(dh * dpr));
		el.innerHTML = ''; el.style.width = dw + 'px'; el.style.height = dh + 'px';
		var c = scaled(ph, pw, phh, cw, ch); c.className = 'photo'; c.style.width = dw + 'px'; c.style.height = dh + 'px';
		c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Your photo of the wall, with two dots to measure it'));
		el.appendChild(c);
		var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + dw + ' ' + dh); svg.setAttribute('aria-hidden', 'true');
		var under = document.createElementNS(ns, 'line'), line = document.createElementNS(ns, 'line');
		under.setAttribute('stroke', 'rgba(0,0,0,.45)'); under.setAttribute('stroke-width', '3.5'); line.setAttribute('stroke', '#fff'); line.setAttribute('stroke-width', '1.5');
		svg.appendChild(under); svg.appendChild(line); el.appendChild(svg);
		var dots = [T('First end'), T('Second end')].map(function (nm, i) {
			var d = document.createElement('button'); d.type = 'button'; d.className = 'dot'; d.setAttribute('aria-label', nm + '. ' + T('Drag it, or move it with the arrow keys.'));
			el.appendChild(d);
			d.addEventListener('pointerdown', function (e) { startDot(e, i); });
			d.addEventListener('keydown', function (e) { keyDot(e, i); });
			return d;
		});
		M = { el: el, k: dw / pw, dw: dw, dh: dh, dots: dots, line: line, under: under, loupe: null };
		placeMeasure();
	}
	function placeMeasure() {
		if (!M) return;
		var d = S.wall.dots, k = M.k;
		[M.under, M.line].forEach(function (l) { l.setAttribute('x1', (d[0].x * k).toFixed(1)); l.setAttribute('y1', (d[0].y * k).toFixed(1)); l.setAttribute('x2', (d[1].x * k).toFixed(1)); l.setAttribute('y2', (d[1].y * k).toFixed(1)); });
		d.forEach(function (p, i) { M.dots[i].style.left = (p.x * k) + 'px'; M.dots[i].style.top = (p.y * k) + 'px'; });
	}
	function moveDot(i, x, y) { var ph = S.wall.photo; S.wall.dots[i] = { x: clamp(x, 0, ph.width), y: clamp(y, 0, ph.height) }; }
	function startDot(e, i) {
		if (!M) return;
		e.preventDefault();
		var dot = M.dots[i], box = M.el.getBoundingClientRect(), k = M.k, p = S.wall.dots[i];
		var offX = e.clientX - (box.left + p.x * k), offY = e.clientY - (box.top + p.y * k), touch = e.pointerType === 'touch';
		dot.classList.add('on'); try { dot.setPointerCapture(e.pointerId); } catch (x) {}
		try { dot.focus({ preventScroll: true }); } catch (x) {}
		showLoupe(i, touch);
		var head = document.querySelector('.top'), roof = (head ? head.getBoundingClientRect().bottom : 0) + 14, floor = window.innerHeight - 14;
		function mv(ev) {
			box = M.el.getBoundingClientRect();
			var cy = clamp(ev.clientY - offY, roof, floor);                                   // the dot stays where it can be seen
			moveDot(i, (ev.clientX - offX - box.left) / k, (cy - box.top) / k); placeMeasure(); showLoupe(i, touch); wallMsg();
		}
		function up() { dot.classList.remove('on'); dot.removeEventListener('pointermove', mv); dot.removeEventListener('pointerup', up); dot.removeEventListener('pointercancel', up); hideLoupe(); wallMsg(); }
		dot.addEventListener('pointermove', mv); dot.addEventListener('pointerup', up); dot.addEventListener('pointercancel', up);
	}
	function keyDot(e, i) {
		var dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!dx && !dy || !M) return;
		e.preventDefault();
		var step = (e.shiftKey ? 10 : 1) / M.k, p = S.wall.dots[i];
		moveDot(i, p.x + dx * step, p.y + dy * step); placeMeasure(); showLoupe(i, false); wallMsg();
		clearTimeout(keyDot.t); keyDot.t = setTimeout(hideLoupe, 900);
	}
	function showLoupe(i, touch) {
		if (!M) return;
		var L = M.loupe, size = 132, zoom = 4, k = M.k, p = S.wall.dots[i], o = S.wall.dots[1 - i], ph = S.wall.photo;
		if (!L) { L = document.createElement('div'); L.className = 'loupe'; L.setAttribute('aria-hidden', 'true'); L.appendChild(canvasOf(size * 2, size * 2)); M.el.appendChild(L); M.loupe = L; }
		var g = L.firstChild.getContext('2d'), span = size / zoom / k, m = size * 2 / span;
		g.fillStyle = '#1c1c1e'; g.fillRect(0, 0, size * 2, size * 2); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		try { g.drawImage(ph, p.x - span / 2, p.y - span / 2, span, span, 0, 0, size * 2, size * 2); } catch (x) {}
		g.beginPath(); g.moveTo(size, size); g.lineTo(size + (o.x - p.x) * m, size + (o.y - p.y) * m); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
		g.beginPath(); g.arc(size, size, 9, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#E8402F'; g.stroke();
		var x = p.x * k - size / 2, y = p.y * k - size - (touch ? 46 : 30), box = M.el.getBoundingClientRect();
		var head = document.querySelector('.top'), roof = (head ? head.getBoundingClientRect().bottom : 0) + 6;
		if (box.top + y < roof) y = Math.max(p.y * k + (touch ? 46 : 30), roof - box.top);         // no room above: below the finger, never under the header
		x = Math.max(8 - box.left, Math.min(window.innerWidth - 8 - size - box.left, x));
		L.style.left = x + 'px'; L.style.top = y + 'px'; L.hidden = false;
	}
	function hideLoupe() { if (M && M.loupe) M.loupe.hidden = true; }
	function wallWidthText() {
		var w = S.wall, L = num(w.len), d = Math.hypot(w.dots[1].x - w.dots[0].x, w.dots[1].y - w.dots[0].y);
		if (!L || d < 20) return '';
		var m = w.photo.width * toM(L, w.unit) / d;
		if (w.unit === 'cm') return T('{1} m', String(Math.round(m * 10) / 10));
		var ft = m / 0.3048; return T('{1} ft', String(ft < 10 ? Math.round(ft * 10) / 10 : Math.round(ft)));
	}
	function wallMsg() {
		var el = document.getElementById('wallmsg'); if (!el || !S.wall) return;
		var w = S.wall, L = num(w.len), d = Math.hypot(w.dots[1].x - w.dots[0].x, w.dots[1].y - w.dots[0].y), t = '', b = false;
		var lf = app.querySelector('[data-f="len"]'); if (lf) lf.setAttribute('aria-invalid', String(bad(w.len)));
		if (bad(w.len)) { t = w.unit === 'cm' ? T('Type just a number, like 76 or 76.5.') : T('Type just a number, like 30 or 30.5.'); b = true; }
		else if (d < 20) { t = T('Move the two dots further apart, onto the two ends of what you measure.'); b = w.tried; }
		else if (!L) { t = T('No length? Tap Hang the painting here and size it by eye.'); }
		else t = T('That makes the wall in your photo about {1} wide. If that sounds wrong, check the dots and the length.', wallWidthText());
		el.textContent = t; el.classList.toggle('bad', b);
	}
	/* The light of a wall photo. A wall photo has furniture in it, so its light cannot simply be blurred (a dark sofa would darken
	   the painting above it). Instead a smooth curved surface is fitted to the brightness of the wall: first to the brighter half of
	   a small copy, then again without the spots that stay well below it (furniture, frames, shadows of things). Brightness only:
	   the colour of a wall is the paint's own, not the light's. As the rooms' light pictures: 1/16 of the photo, sRGB. */
	function lightOf(ph) {
		var W = ph.width, H = ph.height, lw = Math.max(4, Math.round(W / 16)), lh = Math.max(4, Math.round(H / 16));
		var a = scaled(ph, W, H, lw, lh).getContext('2d').getImageData(0, 0, lw, lh).data, n = lw * lh, lum = new Float32Array(n), i, x, y, k;
		for (i = 0; i < n; i++) lum[i] = 0.2126 * OV.toLin[a[i * 4]] + 0.7152 * OV.toLin[a[i * 4 + 1]] + 0.0722 * OV.toLin[a[i * 4 + 2]];
		var sorted = Array.prototype.slice.call(lum).sort(function (p, q) { return p - q; }), med = sorted[n >> 1];
		var use = new Uint8Array(n); for (i = 0; i < n; i++) use[i] = lum[i] >= med ? 1 : 0;
		function terms(px, py) { var u = px / lw - 0.5, v = py / lh - 0.5; return [1, u, v, u * u, u * v, v * v]; }
		var c = null;
		for (var round = 0; round < 4; round++) {
			var A = [], b = [0, 0, 0, 0, 0, 0], r2, j;
			for (r2 = 0; r2 < 6; r2++) A.push([0, 0, 0, 0, 0, 0]);
			for (y = 0; y < lh; y++) for (x = 0; x < lw; x++) {
				i = y * lw + x; if (!use[i]) continue;
				var t = terms(x + 0.5, y + 0.5);
				for (r2 = 0; r2 < 6; r2++) { b[r2] += t[r2] * lum[i]; for (j = 0; j < 6; j++) A[r2][j] += t[r2] * t[j]; }
			}
			for (r2 = 0; r2 < 6; r2++) A[r2][r2] += 1e-6;               // a photo with too little wall still gives a flat answer
			var sol = solve6(A, b); if (!sol) break; c = sol;
			for (i = 0; i < n; i++) { var f = 0, tt = terms((i % lw) + 0.5, ((i / lw) | 0) + 0.5); for (k = 0; k < 6; k++) f += c[k] * tt[k]; use[i] = lum[i] > f * 0.9 ? 1 : 0; }   // spots well below the wall's light are not wall
		}
		var out = new Uint8ClampedArray(n * 4);
		for (y = 0; y < lh; y++) for (x = 0; x < lw; x++) {
			var t2 = terms(x + 0.5, y + 0.5), v2 = med;
			if (c) { v2 = 0; for (k = 0; k < 6; k++) v2 += c[k] * t2[k]; }
			var s8 = OV.srgb(Math.max(0.02, Math.min(1, v2))), o = (y * lw + x) * 4;
			out[o] = out[o + 1] = out[o + 2] = s8; out[o + 3] = 255;
		}
		return new ImageData(out, lw, lh);
	}
	function solve6(A, b) {                                                     // Gauss with pivoting, for the six numbers of the surface
		var n = 6, M = A.map(function (row, i) { return row.concat([b[i]]); }), i, j, k;
		for (i = 0; i < n; i++) {
			var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
			if (Math.abs(M[p][i]) < 1e-12) return null;
			var tmp = M[i]; M[i] = M[p]; M[p] = tmp;
			for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
		}
		var x = new Array(n);
		for (i = n - 1; i >= 0; i--) { var sum = M[i][n]; for (j = i + 1; j < n; j++) sum -= M[i][j] * x[j]; x[i] = sum / M[i][i]; }
		return x;
	}
	function makeOwn(w, byEye) {
		var ph = w.photo, W = ph.width, H = ph.height, d = Math.hypot(w.dots[1].x - w.dots[0].x, w.dots[1].y - w.dots[0].y), real = realSize();
		// by eye (nothing measured): the painting starts at about two fifths of the photo's width, then it is made bigger or smaller by hand
		var ppm = byEye ? Math.min(0.4 * W / real.w, 0.55 * H / real.h) : d / toM(num(w.len), w.unit);
		var json = { id: 'own', kind: 'own', camera: { flat: { u0: W / 2, v0: H / 2, ppm: ppm }, W: W, H: H }, light_side: 'none', wall_white: 0.86, tint: false,
			hang: { x_m: 0, center_m: 0.1 * H / ppm }, over: null, wall: { x_from: -W / 2 / ppm, x_to: W / 2 / ppm, z_from: -H / 2 / ppm, z_to: H / 2 / ppm } };
		var sw = Math.min(640, W), sh = Math.max(1, Math.round(sw * H / W));
		return { id: 'own', json: json, cam: OV.camera(json.camera), big: ph, small: scaled(ph, W, H, sw, sh), light: lightOf(ph), front: null, dots: w.dots.map(function (p) { return { x: p.x, y: p.y }; }), len: byEye ? '' : w.len, unit: w.unit, byEye: !!byEye };
	}
	function useWall() {                                                       // Hang the painting here: measured when a length is typed, by eye when not
		var w = S.wall, d = Math.hypot(w.dots[1].x - w.dots[0].x, w.dots[1].y - w.dots[0].y), L = num(w.len);
		if (bad(w.len) || (L && d < 20)) { w.tried = true; wallMsg(); var lf = app.querySelector('[data-f="len"]'); if (lf && bad(w.len)) lf.focus(); return; }
		hangWall(!L);
	}
	function hangWall(byEye) {
		S.own = makeOwn(S.wall, byEye); S.at.own = null; S.wall = null; S.room = 'own'; S.screen = 'room'; S.line = null; S.undo = null; S.ver++;
		render(); window.scrollTo(0, 0);
	}

	/* ---------- the logo: back to the first screen, with Undo ---------- */
	var homeT = 0;
	function toFirst() {
		if (S.screen === 'start') { window.scrollTo(0, 0); return; }
		S.home = { art: S.art, h: S.h, w: S.w, unit: S.unit, thick: S.thick, other: S.other, room: S.room, at: S.at, own: S.own, screen: S.screen === 'wall' ? 'room' : S.screen, sizeKey: S.sizeKey };
		S.art = null; S.wall = null; S.screen = 'start'; S.framing = false; S.line = null; S.undo = null; S.pending = null; S.saveNote = '';
		S.startNote = S.home.art && S.home.art.example ? T('The example was taken out.') : T('Your painting was taken out.'); S.startBad = false;
		render(); window.scrollTo(0, 0); say(S.startNote + ' ' + T('Undo brings it back.'));
		clearTimeout(homeT); homeT = setTimeout(function () { S.home = null; if (S.screen === 'start') { S.startNote = ''; var n = document.getElementById('startnote'); if (n) n.innerHTML = ''; } }, 20000);
	}
	function homeUndo() {
		var h = S.home; if (!h) return;
		clearTimeout(homeT); S.home = null; S.startNote = '';
		['art', 'h', 'w', 'unit', 'thick', 'other', 'room', 'at', 'own', 'screen', 'sizeKey'].forEach(function (k) { S[k] = h[k]; });
		render(); window.scrollTo(0, 0); say(S.art && S.art.example ? T('The example is back.') : T('Your painting is back.'));
	}

	/* ---------- help ---------- */
	/* The answers are in on-view-help.js. Search looks at the question, at other words people use for it, and at the answer. Accents and endings do not matter. */
	var SKIP = ' a an and are at be but by can cannot could do does for from get got has have how i if in is it its me my no not of on or so that the them this to was what when which why will with you your one as use using please help want need el la los las un una unos unas de del en y o que como mi mis tu es son se no si por para con al lo me esta este esto cuando mas ayuda quiero necesito favor ';
	function plain(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/colour/g, 'color').replace(/\bgray\b/g, 'grey').replace(/[^a-z0-9ñ]+/g, ' ').trim(); }
	function helpText(h) { return [h.a || ''].concat(h.s || [], h.z || '').join(' '); }
	function near(word, q) {
		if (word === q) return 1;
		if (q.length > 1 && word.indexOf(q) === 0) return word.length - q.length < 3 ? 0.85 : 0.6;
		if (q.length < 6 || word.length < 5) return 0;
		var n = q.length - 3; return n >= 4 && word.slice(0, n) === q.slice(0, n) && Math.abs(word.length - q.length) <= 4 ? 0.6 : 0;
	}
	function best(words, q) { return words.reduce(function (m, w) { return Math.max(m, near(w, q)); }, 0); }
	function searchHelp(text) {
		var all = window.ON_VIEW_HELP[LANG], full = plain(text).split(' ').filter(Boolean), qs = full.filter(function (w) { return SKIP.indexOf(' ' + w + ' ') < 0; });
		if (!qs.length) qs = full.filter(function (w) { return w.length > 2; });
		if (!String(text).trim()) return null;
		var rows = all.map(function (h, i) { return { h: h, i: i, score: 0, q: plain(h.q).split(' '), k: plain(h.k).split(' '), a: plain(helpText(h)).split(' ') }; });
		qs.forEach(function (q) {
			var got = rows.map(function (r) { return 4 * best(r.q, q) + 3 * best(r.k, q) + best(r.a, q); }), n = got.filter(function (s) { return s > 1; }).length || got.filter(Boolean).length;
			if (n) got.forEach(function (s, i) { rows[i].score += s * (0.35 + 1 / Math.sqrt(n)); });
		});
		var top = rows.reduce(function (m, r) { return Math.max(m, r.score); }, 0);
		return top ? rows.filter(function (r) { return r.score >= top * 0.45; }).sort(function (x, y) { return y.score - x.score || x.i - y.i; }).slice(0, 8).map(function (r) { return r.h; }) : [];
	}
	function answerHTML(h, open) {
		return '<details name="ov-help"' + (open ? ' open' : '') + ' data-id="' + h.id + '"><summary>' + esc(h.q) + '</summary><div class="ans">' + (h.a ? '<p>' + esc(h.a) + '</p>' : '') +
			(h.s ? '<ol>' + h.s.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '') + (h.z ? '<p>' + esc(h.z) + '</p>' : '') + '</div></details>';
	}
	function helpList(text) {
		var all = window.ON_VIEW_HELP[LANG], hits = searchHelp(text || ''), en = window.ON_VIEW_HELP.en;
		var foot = '<p class="help-foot"><a class="textbtn" href="https://unfunded.ai/' + (LANG === 'es' ? 'es/' : '') + 'contact/" target="_blank" rel="noopener">' + T('Still stuck? Write to us') + '</a></p>';
		if (!hits) return ['how', 'fix'].map(function (g) {
			return '<section><h3>' + (g === 'how' ? T('How to') : T('When something goes wrong')) + '</h3><div class="qa">' + all.filter(function (h, i) { return en[i].g === g; }).map(function (h) { return answerHTML(h); }).join('') + '</div></section>';
		}).join('') + foot;
		if (!hits.length) return '<p class="none">' + esc(T('Nothing found for “{1}”. Try one simple word, like size, room or save.', text.trim())) + '</p>' + foot;
		return '<div class="qa">' + hits.map(function (h, i) { return answerHTML(h, i === 0); }).join('') + '</div>' + foot;
	}
	function openHelp(at) {
		var last = document.activeElement;
		sheet.innerHTML = '<div class="sheet-top"><div class="sheet-head"><h2 id="sheet-title">' + T('Help') + '</h2><button type="button" class="chip" data-act="close">' + T('Done') + '</button></div>' +
			'<div class="find"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.7 12.7L17 17"/></svg><input type="search" id="find" placeholder="' + T('Search help') + '" aria-label="' + T('Search help') + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"><button type="button" class="find-x" data-act="findclear" aria-label="' + T('Clear') + '" hidden><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg></button></div></div>' +
			credit() + '<div id="answers">' + helpList('') + '</div>';
		sheet.scrollTop = 0; sheetWrap.hidden = false; sheetWrap._last = last; behind(true);
		var d = at && sheet.querySelector('details[data-id="' + at + '"]');
		if (d) { d.open = true; var sm = d.querySelector('summary'); setTimeout(function () { sheet.scrollTop = Math.max(0, d.offsetTop - sheet.querySelector('.sheet-top').offsetHeight - 8); try { sm.focus({ preventScroll: true }); } catch (e) {} }, 30); return; }
		var b = TOUCH ? sheet.querySelector('[data-act="close"]') : document.getElementById('find'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
	}
	var findT = 0;
	function findNow() {
		var f = document.getElementById('find'); if (!f) return;
		document.getElementById('answers').innerHTML = helpList(f.value); sheet.scrollTop = 0;
		sheet.querySelector('.find-x').hidden = !f.value;
		clearTimeout(findT); findT = setTimeout(function () {
			if (!f.value.trim() || sheetWrap.hidden) return;
			var n = sheet.querySelectorAll('#answers details').length; say(n === 1 ? T('1 answer') : n ? T('{1} answers', n) : document.querySelector('#answers .none').textContent);
		}, 600);
	}
	sheet.addEventListener('input', function (e) { if (e.target.id === 'find') findNow(); });
	sheet.addEventListener('keydown', function (e) { if (e.target.id === 'find' && e.key === 'Enter') { e.preventDefault(); clearTimeout(findT); var s1 = sheet.querySelector('#answers summary'); if (s1) s1.focus(); else e.target.blur(); } });
	function behind(on) { var h = document.querySelector('.top'); if (h) h.inert = on; app.inert = on; }
	function closeSheet() { sheetWrap.hidden = true; behind(false); if (sheetWrap._last && sheetWrap._last.focus) sheetWrap._last.focus(); }
	sheet.addEventListener('toggle', function (e) {                    // one answer open at a time, also in browsers that do not do it by themselves
		if (e.target.tagName === 'DETAILS' && e.target.open) Array.prototype.forEach.call(sheet.querySelectorAll('details[open]'), function (d) { if (d !== e.target) d.open = false; });
	}, true);

	/* ---------- taps ---------- */
	function refocus(sel) { var el = sel && app.querySelector(sel); if (el) try { el.focus({ preventScroll: true }); } catch (e) {} }
	document.addEventListener('click', function (e) {
		if (S.pickTint && S.screen === 'size' && S.art && !S.busy) { var pc = e.target.closest('#paint canvas'); if (pc) { pickAt(pc, e); return; } }
		var t = e.target.closest('[data-act],[data-room],[data-unit],[data-thick],[data-wunit],[data-shape],[data-size],[data-cat],[data-frame],[data-fkind],[data-fstep]'); if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true') return;
		if (t.dataset.cat) {
			if (S.cat !== t.dataset.cat) { S.cat = t.dataset.cat; refreshShelf(); }
			if (!narrow() && !S.busy && S.room !== 'own' && catOf(S.room) !== S.cat) { var first = app.querySelector('.shelf-box .rm[data-room]'); if (first) openRoom(first.dataset.room); }
			return;
		}
		if (t.dataset.size) { sizeStep(+t.dataset.size); return; }
		if (t.dataset.fstep != null) { if (!S.busy) pickWide(+t.dataset.fstep); return; }
		if (t.dataset.fkind) { if (!S.busy && S.fkind !== t.dataset.fkind) { S.fkind = t.dataset.fkind; rebuildCol(); refocus('[data-fkind="' + S.fkind + '"]'); } return; }
		if (t.dataset.frame != null) { if (!S.busy) pickFrame(t.dataset.frame); return; }
		if (t.dataset.shape != null) { if (!S.busy && t.dataset.shape !== S.room) { var keepY = window.scrollY; openRoom(t.dataset.shape); if (!narrow()) window.scrollTo(0, keepY); } return; }
		if (t.dataset.room != null) { if (!S.busy) openRoom(t.dataset.room); return; }
		if (t.dataset.unit) { S.unit = t.dataset.unit; keep('unit', S.unit); render(); refocus('[data-unit="' + S.unit + '"]'); return; }
		if (t.dataset.wunit) { S.wall.unit = t.dataset.wunit; render(); refocus('[data-wunit="' + S.wall.unit + '"]'); return; }
		if (t.dataset.thick) { S.thick = t.dataset.thick; render(); refocus(S.thick === 'other' ? '[data-f="other"]' : '[data-thick="' + S.thick + '"]'); return; }
		switch (t.dataset.act) {
			case 'add': if (!S.busy) { pick.value = ''; pick.click(); } break;
			case 'example': if (!S.busy) example(); break;
			case 'help': openHelp(); break;
			case 'how': openHelp('real'); break;
			case 'close': closeSheet(); break;
			case 'findclear': var fd = document.getElementById('find'); fd.value = ''; findNow(); fd.focus(); break;
			case 'lang':
				if (S.busy || t.dataset.lang === LANG) break;
				keep('lang', t.dataset.lang); setLang(kept.lang); S.line = null; S.saveNote = ''; S.pending = null;
				if (!kept.unit) {                                                  // no unit picked yet: the language's own
					var lu = LANG === 'es' ? 'cm' : 'in';
					if (!S.art) S.unit = lu;
					else if (S.art.example && S.unit !== lu) {                      // the example, never typed by anyone: its size in the new unit
						var cf = lu === 'cm' ? 2.54 : 1 / 2.54, cv = function (v) { return String(Math.round(num(v) * cf * 10) / 10); };
						S.h = cv(S.h); S.w = cv(S.w); if (S.thick === 'other') S.other = cv(S.other); S.unit = lu; S.sizeKey = sizeKey();
					}
				}
				if (S.screen === 'start' && !S.home) S.startNote = '';
				render(); break;
			case 'home': toFirst(); break;
			case 'homeundo': homeUndo(); break;
			case 'unstraight': if (S.art && S.art.str) { S.art.straight = false; syncTone(S.art, true); render(); say(T('Your photo is used as it is.')); refocus('[data-act="restraight"]'); } break;
			case 'restraight': if (S.art && S.art.str) { S.art.straight = true; syncTone(S.art, true); render(); say(S.art.framed ? T('On View cut your painting out of the photo, without the wall and the frame, and made it straight.') : T('On View cut your painting out of the photo and made it straight.')); refocus('[data-act="unstraight"]'); } break;
			case 'swap': var y = S.h; S.h = S.w; S.w = y; render(); refocus('[data-f="h"]'); break;
			case 'tint': if (S.art && S.screen === 'size' && !S.busy) {     // on, off, on. The first time the wall round the painting is taken as white; when it cannot be read, On View asks for something white
				var ta = S.art;
				if (S.pickTint) endPick(T('No spot was picked.'));
				else if (colorOn(ta)) { ta.tone.g = null; toneChanged(); syncTone(ta); say(T('True color is off. The color is as it was.')); refocus('[data-act="tint"]'); }
				else {
					var wl = ta.lastG ? { gains: ta.lastG } : ta.wall || { why: '' };
					if (wl.gains) { if (!ta.tone) ta.tone = { g: null, light: 0 }; ta.tone.g = ta.lastG = wl.gains; toneChanged(); syncTone(ta); say(T('True color is on. The tint is out of the picture. Press again to go back.')); }
					else { S.pickTint = true; S.pickMsg = ''; S.pickWhy = wl.why || ''; toneChanged(); say((WHY[S.pickWhy] ? T(WHY[S.pickWhy]) + ' ' : '') + T('Tap a spot in the painting that should be white.')); }
					refocus('[data-act="tint"]');
				}
			} break;
			case 'tintpick': if (S.art && S.screen === 'size' && !S.busy) { S.pickTint = true; S.pickMsg = ''; S.pickWhy = ''; toneChanged(); say(T('Tap a spot in the painting that should be white.')); refocus('[data-act="tint"]'); } break;
			case 'tintcancel': endPick(T('No spot was picked.')); break;
			case 'rooms':
				var c = sizeCheck();
				if (c.stop) { S.tried = true; sizeMsg(); refocus('[data-f="' + c.at + '"]'); break; }
				syncTone(S.art); toRooms(); break;
			case 'size': S.screen = 'size'; S.tried = false; S.framing = false; render(); window.scrollTo(0, 0); break;
			case 'save': save(); break;
			case 'frame': if (!S.busy && OVF) { var fs = frameSpec(); S.framing = true; S.fkind = fs ? fs.kind : (S.fkind || 'floater'); keep('framed', 1); rebuildCol(); refocus('[data-fkind="' + S.fkind + '"]'); } break;
			case 'fdone': S.framing = false; rebuildCol(); refocus('[data-act="frame"]'); break;
			case 'fnone': if (!S.busy) pickFrame(''); break;
			case 'fthin': if (!S.busy) stepFrame(-1); break;
			case 'hand': hand(); break;
			case 'lineundo': lineUndo(); break;
			case 'gallery': openGallery(); break;
			case 'measure': if (S.own) { S.wall = { photo: S.own.big, dots: S.own.dots.map(function (p) { return { x: p.x, y: p.y }; }), len: S.own.len, unit: S.own.unit, tried: false }; S.screen = 'wall'; render(); window.scrollTo(0, 0); } break;
			case 'wallphoto': pickWall.value = ''; pickWall.click(); break;
			case 'wallback': S.wall = null; S.screen = 'room'; render(); window.scrollTo(0, 0); break;
			case 'usewall': useWall(); break;
		}
	});
	sheetWrap.addEventListener('click', function (e) { if (e.target === sheetWrap) closeSheet(); });
	document.addEventListener('keydown', function (e) {
		if (e.key === 'Escape' && !sheetWrap.hidden) { closeSheet(); return; }
		if (e.key === 'Escape' && S.pickTint) { endPick(T('No spot was picked.')); return; }
		if (e.key === 'Tab' && !sheetWrap.hidden) {                       // Tab goes round inside an open sheet
			var f = Array.prototype.filter.call(sheet.querySelectorAll('button,summary,[href],input,select'), function (x) { return !x.hidden; }), first = f[0], last = f[f.length - 1];
			if (!sheet.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
			else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
			else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
			return;
		}
		var tag = (e.target && e.target.tagName) || '';
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && tag !== 'INPUT' && tag !== 'TEXTAREA') {
			var u = app.querySelector('[data-act="lineundo"],[data-act="homeundo"],[data-act="unstraight"]'); if (u) { e.preventDefault(); u.click(); }
			return;
		}
		if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('field')) {   // Enter in a size box: on to the rooms
			e.preventDefault(); var go = app.querySelector('[data-act="rooms"],[data-act="usewall"]'); if (go) go.click();
		}
	});
	app.addEventListener('input', function (e) {
		var f = e.target.dataset && e.target.dataset.f; if (!f) return;
		if (f === 'len') { if (S.wall) { S.wall.len = e.target.value; wallMsg(); } return; }
		if (f === 'light') {                                        // darker or lighter: the painting follows the slider; the rooms get it when the slider is let go
			var la = S.art; if (!la || S.busy) return;
			if (!la.tone) la.tone = { g: null, light: 0 };
			if (lightDown && Math.abs(+e.target.value) < 10) e.target.value = 0;      // near the middle a finger or a mouse catches the middle: the light as it was
			la.tone.light = Math.max(-1, Math.min(1, (+e.target.value || 0) / 100));
			if (S.pickTint) { S.pickTint = false; S.pickMsg = ''; S.pickWhy = ''; }
			if (!toneRaf) toneRaf = requestAnimationFrame(function () { toneRaf = 0; if (S.art && S.screen === 'size') drawPaint(); });
			return;
		}
		S[f] = e.target.value; sizeMsg();
	});
	var toneRaf = 0, lightDown = false;
	app.addEventListener('pointerdown', function (e) { if (e.target.dataset && e.target.dataset.f === 'light') lightDown = true; }, true);
	['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { lightDown = false; }, true); });
	app.addEventListener('change', function (e) { if (e.target.dataset && e.target.dataset.f === 'light' && S.art) { syncTone(S.art); if (S.screen === 'size') toneChanged(); refocus('[data-f="light"]'); } });
	pick.addEventListener('change', function () { var f = pick.files && pick.files[0]; if (f) addPainting(f); });
	pickWall.addEventListener('change', function () { var f = pickWall.files && pickWall.files[0]; if (f) startWall(f); });
	// a photo dropped anywhere on the page (computers): the painting, or the wall while a wall is being measured
	document.addEventListener('dragover', function (e) { e.preventDefault(); });
	document.addEventListener('drop', function (e) {
		e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
		if (S.screen === 'wall') startWall(f); else addPainting(f);
	});
	var rs = 0, lastW = window.innerWidth;
	window.addEventListener('resize', function () {
		clearTimeout(rs); rs = setTimeout(function () {
			if (window.innerWidth === lastW) return;                       // a phone's address bar coming and going changes only the height
			lastW = window.innerWidth;
			if (S.screen === 'room' && S.framing) rebuildCol();              // the tray moves between under the room (phone) and beside it (computer)
			else if (S.screen === 'room' && V) buildView();
			if (S.screen === 'room') fitShelf();
			if (S.screen === 'wall') buildMeasure();
		}, 150);
	});

	/* The header sits where Paid's does: right under the clock (22 Dec 2026). An installed app that starts BELOW the clock adds no room
	   at all, whatever the safe area says: on iOS 26.1 and later the app starts below the clock and the safe area still reports the
	   clock's height (WebKit bug 313800), which put the header twice as low. An app drawn UNDER the clock uses the safe area, or the
	   clock's height by hand when it reports none (Drove's sums). Worked out at the start and when the phone turns, never when only
	   the height changes (the keyboard). */
	var clockW = -1;
	function clockRoom() {
		if (window.innerWidth === clockW) return; clockW = window.innerWidth;
		var root = document.documentElement;
		var standalone = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
		if (!standalone || window.innerWidth > window.innerHeight) { root.style.removeProperty('--top'); return; }
		if (screen.height - window.innerHeight >= 20) { root.style.setProperty('--top', '0px'); return; }   // starts below the clock
		var probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top);visibility:hidden;pointer-events:none';
		root.appendChild(probe); var safe = probe.offsetHeight; probe.remove();
		if (safe >= 20) { root.style.removeProperty('--top'); return; }
		var h = screen.height;
		root.style.setProperty('--top', (h >= 874 ? 62 : h >= 852 ? 59 : h >= 812 ? 47 : 20) + 'px');
	}
	clockRoom(); window.addEventListener('resize', clockRoom); window.addEventListener('orientationchange', function () { clockW = -1; setTimeout(clockRoom, 300); });
	// iPhones show a pressed button (:active) only when the page listens to touches; it does nothing else
	document.addEventListener('touchstart', function () {}, { passive: true });
	try {
		if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !DEMO) {
			window.addEventListener('load', function () { try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {} });
		}
	} catch (e) {}
	setLang(LANG);
	count('opened/on-view');
	window.OnViewApp = { state: S, search: searchHelp, addPainting: addPainting, example: example, rooms: R, startWall: startWall, kindOf: catOf };
	render();
})();
