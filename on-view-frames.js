/* On View · frames. A frame is built like a real one: four lengths of moulding with a real cross-section, cut at 45 degrees.
   The light comes from straight above, as the room's shadow does, so on the top length the slopes that face up are lighter and on the
   bottom length they are darker. Everything is in real inches and drawn at its real size. Everything happens on this device.

   OVF.kinds                         the kinds of frame, in the order of the tray
   OVF.list(kind)                    the frames of a kind: [{ id, name, kind, widths (inches) }]
   OVF.get(id)                       one frame, or null
   OVF.home(spec)                    the width a frame starts on (an index into widths)
   OVF.margin(spec, step)            how far the frame's outer edge is from the painting's edge, in inches
   OVF.outer(size, spec, step)       the size of painting and frame together, from the painting's size (metres)
   OVF.side(spec)                    the colour of the frame's sides
   OVF.picture(spec, step, w, h, ppi)   the frame alone, seen straight on, for a painting w by h inches: { canvas, cache }.
                                     The middle is see-through: it is laid over the painting. At least ppi pixels to the inch.
   OVF.sample(art, w, h, spec, step, wpx, hpx, wide)   a corner sample for the tray: the upper left corner of this painting in the frame */
(function (root) {
	'use strict';
	var IN = 0.0254, OVF = {};

	/* ---------- small helpers ---------- */
	function rnd(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	function noise1(seed, n) { var r = rnd(seed), a = new Float32Array(n + 2), i; for (i = 0; i < n + 2; i++) a[i] = r(); return function (x) { x = ((x % n) + n) % n; var i0 = x | 0, f = x - i0; f = f * f * (3 - 2 * f); return a[i0] * (1 - f) + a[i0 + 1] * f; }; }
	function noise2(seed, n) { var r = rnd(seed), a = new Float32Array(n * n), i; for (i = 0; i < n * n; i++) a[i] = r(); return function (x, y) { x = ((x % n) + n) % n; y = ((y % n) + n) % n; var x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n, fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return (a[y0 * n + x0] * (1 - fx) + a[y0 * n + x1] * fx) * (1 - fy) + (a[y1 * n + x0] * (1 - fx) + a[y1 * n + x1] * fx) * fy; }; }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function lerp(a, b, t) { return a + (b - a) * t; }
	function ramp(stops, t) { t = clamp(t, 0, 1) * (stops.length - 1); var i = Math.min(stops.length - 2, t | 0), f = t - i; return [lerp(stops[i][0], stops[i + 1][0], f), lerp(stops[i][1], stops[i + 1][1], f), lerp(stops[i][2], stops[i + 1][2], f)]; }

	/* ---------- finishes ---------- */
	var FIN = {
		black:     { kind: 'paint', rgb: [27, 27, 29], var: 0.035 },
		ebony:     { kind: 'paint', rgb: [21, 19, 18], var: 0.05, lift: 150 },
		white:     { kind: 'paint', rgb: [243, 241, 236], var: 0.012 },
		cream:     { kind: 'paint', rgb: [233, 225, 206], var: 0.014 },
		grey:      { kind: 'paint', rgb: [136, 136, 133], var: 0.02 },
		red:       { kind: 'paint', rgb: [176, 30, 36], var: 0.02 },
		maple:     { kind: 'wood', rgb: [217, 190, 150], dark: [176, 142, 100], grain: 0.5, lines: 15 },
		oak:       { kind: 'wood', rgb: [193, 154, 104], dark: [128, 92, 54], grain: 0.8, lines: 8 },
		walnut:    { kind: 'wood', rgb: [104, 72, 50], dark: [58, 38, 26], grain: 0.75, lines: 11 },
		mahogany:  { kind: 'wood', rgb: [124, 58, 38], dark: [66, 26, 18], grain: 0.6, lines: 12 },
		espresso:  { kind: 'wood', rgb: [58, 42, 33], dark: [30, 20, 15], grain: 0.6, lines: 11 },
		gold:      { kind: 'leaf', stops: [[70, 46, 12], [150, 108, 38], [205, 163, 78], [236, 205, 128], [252, 240, 196]] },
		antgold:   { kind: 'leaf', stops: [[44, 24, 8], [112, 70, 24], [164, 118, 50], [200, 160, 88], [232, 208, 152]] },
		silver:    { kind: 'leaf', stops: [[52, 52, 56], [120, 121, 125], [178, 179, 181], [216, 216, 215], [248, 248, 246]] },
		antsilver: { kind: 'leaf', stops: [[40, 38, 36], [98, 94, 88], [146, 141, 132], [186, 181, 170], [224, 219, 208]] },
		champagne: { kind: 'leaf', stops: [[74, 62, 44], [150, 134, 104], [200, 186, 154], [230, 219, 192], [250, 245, 230]] },
		bronze:    { kind: 'leaf', stops: [[36, 22, 12], [92, 62, 36], [136, 98, 60], [176, 138, 94], [216, 188, 148]] },
		mblack:    { kind: 'metal', rgb: [40, 40, 43] },
		msilver:   { kind: 'metal', rgb: [196, 198, 201] },
		mgold:     { kind: 'metal', rgb: [204, 174, 110] },
		mpewter:   { kind: 'metal', rgb: [122, 120, 115] },
		mred:      { kind: 'metal', rgb: [168, 34, 40] }
	};

	/* ---------- cross-sections: height in inches at t (0 = outer edge, 1 = inner edge), for a moulding W inches wide ---------- */
	function ease(t, a, b) { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	function reeds(t, a, b, n, h) { if (t < a || t >= b) return 0; var x = (t - a) / (b - a) * n, f = x - Math.floor(x); return h * Math.sqrt(Math.max(0, 1 - (2 * f - 1) * (2 * f - 1))); }
	var PROFILE = {
		flat: function (t, W) { var e = Math.min(0.18, 0.03 / W); return 0.03 * ease(t, 0, e); },                       // a floater's face: flat, the two edges eased
		gallery: function (t, W) { var e = Math.min(0.4, 0.05 / W), c = Math.min(0.45, 0.14 / W); return 0.05 * ease(t, 0, e) - 0.16 * ease(t, 1 - c, 1); },   // flat, a small slope in to the painting
		metal: function (t, W) { var e = Math.min(0.5, 0.04 / W); return 0.03 * (ease(t, 0, e) - ease(t, 1 - e, 1)) + 0.012 * Math.sin(Math.PI * t); },          // a slim metal section, very slightly domed
		panel: function (t, W) {                                                                                                               // the classic gold frame: raised outer rim, wide panel, small inner lip
			var k = W / 3, rim = Math.sin(Math.PI * clamp(t / 0.2, 0, 1)) * 0.30 * k + 0.25 * k * ease(t, 0, 0.1) * (1 - ease(t, 0.14, 0.26));
			var pan = 0.30 * k - 0.10 * k * ease(t, 0.26, 0.8);
			var lip = Math.sin(Math.PI * clamp((t - 0.82) / 0.1, 0, 1)) * 0.10 * k;
			return rim + pan * ease(t, 0.02, 0.2) * (1 - 0.75 * ease(t, 0.93, 1)) + lip;
		},
		reeded: function (t, W) {                                                                                                              // bundles of fine reeds, a plain flat between them (the 1870s artist's frame)
			var base = W * (0.10 * ease(t, 0, 0.03) + 0.05 * (1 - ease(t, 0.30, 0.36)) + 0.03 * ease(t, 0.70, 0.76) - 0.10 * ease(t, 0.96, 1));
			return base + reeds(t, 0.03, 0.30, 5, W * 0.027) + reeds(t, 0.76, 0.96, 4, W * 0.025);
		},
		cassetta: function (t, W) {                                                                                                            // Italian: a flat dark band between two gilded mouldings
			return W * (0.10 * Math.sin(Math.PI * clamp(t / 0.20, 0, 1)) + 0.05 * ease(t, 0.01, 0.05) * (1 - ease(t, 0.96, 1)) + 0.07 * Math.sin(Math.PI * clamp((t - 0.76) / 0.18, 0, 1)));
		},
		beaded: function (t, W, u) {                                                                                                           // straight, with a twisted rope outside and a row of pearls inside (Louis XVI)
			var k = W / 3, z = PROFILE.panel(t, W) * 0.8, r = 0.055 * W, pitch = r * 2.08, du = ((u / pitch) % 1 - 0.5) * pitch, dt = (t - 0.86) * W, rr = du * du + dt * dt;
			if (rr < r * r) z += Math.sqrt(r * r - rr) * 0.9;
			var rope = Math.sin(Math.PI * clamp((t - 0.02) / 0.16, 0, 1)); if (rope > 0) z += rope * 0.03 * W * (0.5 + 0.5 * Math.sin(2 * Math.PI * (u / (0.20 * W) + t * 5)));
			return z;
		},
		ripple: function (t, W, u) {                                                                                                           // Dutch 17th century: dark wood, bands of fine waves cut across the moulding
			var z = W * (0.06 * ease(t, 0, 0.04) + 0.10 * Math.sin(Math.PI * clamp((t - 0.30) / 0.42, 0, 1)) + 0.04 * ease(t, 0.72, 0.76) - 0.08 * ease(t, 0.95, 1));
			var band = Math.sin(Math.PI * clamp((t - 0.06) / 0.20, 0, 1)) + Math.sin(Math.PI * clamp((t - 0.76) / 0.17, 0, 1));
			return z + band * 0.016 * W * (0.5 + 0.5 * Math.sin(2 * Math.PI * u / (0.085 * W)));
		}
	};
	var ALONG = { beaded: 1, ripple: 1 };

	/* ---------- the frames ---------- */
	var FRAMES = {
		'floater-maple': { kind: 'floater', type: 'floater', face: 'maple', widths: [0.125, 0.25, 0.375, 0.75], name: 'Light wood' },
		'floater-oak': { kind: 'floater', type: 'floater', face: 'oak', widths: [0.125, 0.25, 0.375, 0.75], name: 'Oak' },
		'floater-walnut': { kind: 'floater', type: 'floater', face: 'walnut', widths: [0.125, 0.25, 0.375, 0.75], name: 'Walnut' },
		'floater-espresso': { kind: 'floater', type: 'floater', face: 'espresso', widths: [0.125, 0.25, 0.375, 0.75], name: 'Dark brown' },
		'floater-black': { kind: 'floater', type: 'floater', face: 'black', widths: [0.125, 0.25, 0.375, 0.75], name: 'Black' },
		'floater-white': { kind: 'floater', type: 'floater', face: 'white', widths: [0.125, 0.25, 0.375, 0.75], name: 'White' },
		'floater-grey': { kind: 'floater', type: 'floater', face: 'grey', widths: [0.125, 0.25, 0.375, 0.75], name: 'Grey' },
		'floater-red': { kind: 'floater', type: 'floater', face: 'red', widths: [0.125, 0.25, 0.375, 0.75], name: 'Red' },
		'floater-gold': { kind: 'floater', type: 'floater', face: 'gold', widths: [0.125, 0.25, 0.375, 0.75], name: 'Gold' },
		'floater-silver': { kind: 'floater', type: 'floater', face: 'silver', widths: [0.125, 0.25, 0.375, 0.75], name: 'Silver' },
		'floater-champagne': { kind: 'floater', type: 'floater', face: 'champagne', widths: [0.125, 0.25, 0.375, 0.75], name: 'Champagne' },
		'floater-black-gold': { kind: 'floater', type: 'floater', face: 'black', widths: [0.125, 0.25, 0.375, 0.75], name: 'Black, gold edge', zones: [[0.62, 1, 'gold']] },
		'floater-white-gold': { kind: 'floater', type: 'floater', face: 'white', widths: [0.125, 0.25, 0.375, 0.75], name: 'White, gold edge', zones: [[0.62, 1, 'gold']] },
		'classic-black': { kind: 'classic', type: 'cap', face: 'black', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Black' },
		'classic-white': { kind: 'classic', type: 'cap', face: 'white', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'White' },
		'classic-cream': { kind: 'classic', type: 'cap', face: 'cream', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Off-white' },
		'classic-grey': { kind: 'classic', type: 'cap', face: 'grey', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Grey' },
		'classic-red': { kind: 'classic', type: 'cap', face: 'red', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Red' },
		'classic-maple': { kind: 'classic', type: 'cap', face: 'maple', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Light wood' },
		'classic-oak': { kind: 'classic', type: 'cap', face: 'oak', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Oak' },
		'classic-walnut': { kind: 'classic', type: 'cap', face: 'walnut', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Walnut' },
		'classic-mahogany': { kind: 'classic', type: 'cap', face: 'mahogany', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Mahogany' },
		'classic-espresso': { kind: 'classic', type: 'cap', face: 'espresso', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Dark brown' },
		'classic-gold': { kind: 'classic', type: 'cap', face: 'gold', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Gold' },
		'classic-silver': { kind: 'classic', type: 'cap', face: 'silver', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Silver' },
		'classic-champagne': { kind: 'classic', type: 'cap', face: 'champagne', profile: 'gallery', widths: [0.375, 0.75, 1.25, 2], name: 'Champagne' },
		'metal-black': { kind: 'metal', type: 'cap', face: 'mblack', profile: 'metal', over: 0.125, widths: [0.125, 0.25, 0.4375, 0.75], name: 'Black' },
		'metal-silver': { kind: 'metal', type: 'cap', face: 'msilver', profile: 'metal', over: 0.125, widths: [0.125, 0.25, 0.4375, 0.75], name: 'Silver' },
		'metal-gold': { kind: 'metal', type: 'cap', face: 'mgold', profile: 'metal', over: 0.125, widths: [0.125, 0.25, 0.4375, 0.75], name: 'Gold' },
		'metal-pewter': { kind: 'metal', type: 'cap', face: 'mpewter', profile: 'metal', over: 0.125, widths: [0.125, 0.25, 0.4375, 0.75], name: 'Pewter' },
		'metal-red': { kind: 'metal', type: 'cap', face: 'mred', profile: 'metal', over: 0.125, widths: [0.125, 0.25, 0.4375, 0.75], name: 'Red' },
		'gold': { kind: 'gold', type: 'cap', face: 'gold', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Gold' },
		'antique-gold': { kind: 'gold', type: 'cap', face: 'antgold', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Antique gold' },
		'silver': { kind: 'gold', type: 'cap', face: 'silver', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Silver' },
		'antique-silver': { kind: 'gold', type: 'cap', face: 'antsilver', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Antique silver' },
		'champagne': { kind: 'gold', type: 'cap', face: 'champagne', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Champagne' },
		'bronze': { kind: 'gold', type: 'cap', face: 'bronze', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Bronze' },
		'black-gold': { kind: 'gold', type: 'cap', face: 'black', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Black with gold', zones: [[0.80, 1, 'gold']] },
		'black-silver': { kind: 'gold', type: 'cap', face: 'black', profile: 'panel', widths: [1.5, 2.25, 3], name: 'Black with silver', zones: [[0.80, 1, 'silver']] },
		'white-gold': { kind: 'gold', type: 'cap', face: 'cream', profile: 'panel', widths: [1.5, 2.25, 3], name: 'White with gold', zones: [[0.80, 1, 'gold']] },
		'dutch-black': { kind: 'period', type: 'cap', face: 'ebony', profile: 'ripple', widths: [2, 2.75, 3.5], name: 'Dutch black' },
		'dutch-black-gold': { kind: 'period', type: 'cap', face: 'ebony', profile: 'ripple', widths: [2, 2.75, 3.5], name: 'Dutch black, gold edge', zones: [[0.93, 1, 'antgold']] },
		'reeded-gold': { kind: 'period', type: 'cap', face: 'gold', profile: 'reeded', widths: [2, 2.75, 3.5], name: 'Reeded gold' },
		'reeded-silver': { kind: 'period', type: 'cap', face: 'antsilver', profile: 'reeded', widths: [2, 2.75, 3.5], name: 'Reeded silver' },
		'beaded-gold': { kind: 'period', type: 'cap', face: 'antgold', profile: 'beaded', widths: [2, 2.75, 3.5], name: 'Beaded gold' },
		'cassetta': { kind: 'period', type: 'cap', face: 'black', profile: 'cassetta', widths: [2, 2.75, 3.5], name: 'Black and gold band', zones: [[0, 0.21, 'antgold'], [0.75, 1, 'antgold']] }
	};
	var GAP = 0.125, OVER = 0.25;                       // a floater's dark gap, the same on every floater; how far a frame sits over the painting's edge (inches)
	var KINDS = ['floater', 'classic', 'metal', 'gold', 'period'];
	Object.keys(FRAMES).forEach(function (id) { FRAMES[id].id = id; });
	OVF.kinds = KINDS;
	OVF.list = function (kind) { return Object.keys(FRAMES).filter(function (id) { return FRAMES[id].kind === kind; }).map(function (id) { return FRAMES[id]; }); };
	OVF.get = function (id) { return (id && FRAMES[id]) || null; };
	OVF.home = function (spec) { return spec.widths.length > 3 ? 2 : 1; };
	OVF.margin = function (spec, step) { var W = spec.widths[step]; return spec.type === 'floater' ? GAP + W : W - (spec.over || OVER); };
	function deeper(spec) { return spec.type === 'floater' ? 0.375 : spec.profile === 'gallery' || spec.profile === 'metal' ? 0.4 : 0.6; }   // how much further than the canvas the frame stands out from the wall (inches)
	OVF.outer = function (size, spec, step) { var add = OVF.margin(spec, step) * IN; return { w: size.w + 2 * add, h: size.h + 2 * add, d: size.d + deeper(spec) * IN }; };
	OVF.side = function (spec) {                         // what the camera sees of the frame from the side: its own finish, a little in shade
		var f = FIN[spec.side || spec.face], c = f.rgb || f.stops[2];
		return 'rgb(' + Math.round(c[0] * 0.82) + ',' + Math.round(c[1] * 0.82) + ',' + Math.round(c[2] * 0.82) + ')';
	};

	/* ---------- one length of moulding, as pixels: len along, wid across. rail = 'T' | 'B' | 'L' | 'R' ---------- */
	function railPixels(spec, Win, len, wid, ppi, rail, seed) {
		var fin = FIN[spec.face], zones = spec.zones || [], pname = spec.type === 'floater' ? 'flat' : spec.profile, prof = PROFILE[pname], along = !!ALONG[pname];
		var horiz = rail === 'T' || rail === 'B', w = horiz ? len : wid, h = horiz ? wid : len, img = new ImageData(w, h), d = img.data;
		var upA = rail === 'T' ? 1 : rail === 'B' ? -1 : 0, upU = horiz ? 0 : 1, up = upA, step = Win / wid;
		function light(sa, su) {                                            // light from straight above and in front: sa = slope across (rising to the painting), su = slope along
			var nl = 1 / Math.sqrt(1 + sa * sa + su * su), dif = (0.80 + 0.60 * (sa * upA + su * upU) - 0.10 * (upA ? Math.abs(su) : Math.abs(sa))) * nl;
			return 0.30 + 0.70 * clamp(dif, 0, 1.6) / 0.80;
		}
		var shade = new Float32Array(wid), i;
		if (!along) for (i = 0; i < wid; i++) shade[i] = light((prof((i + 1) / wid, Win, 0) - prof(i / wid, Win, 0)) / step, 0);
		var nA = noise1(seed, 512), nB = noise1(seed + 7, 512), nC = noise1(seed + 13, 512), nD = noise1(seed + 29, 64), n2 = noise2(seed + 41, 64);
		var leafLen = 3.375 * ppi, u, t, x, y, z;
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
			if (horiz) { u = x; t = rail === 'T' ? y : wid - 1 - y; } else { u = y; t = rail === 'L' ? x : wid - 1 - x; }
			var tt = (t + 0.5) / wid, ui = u / ppi, ti = tt * Win, s, f = fin, c;
			if (along) { var z0 = prof(tt, Win, ui); s = light((prof(tt + 1 / wid, Win, ui) - z0) / step, (prof(tt, Win, ui + 1 / ppi) - z0) * ppi); } else s = shade[t];
			for (z = 0; z < zones.length; z++) if (tt >= zones[z][0] && tt < zones[z][1]) f = FIN[zones[z][2]];
			if (f.kind === 'paint') {
				var v = 1 + f.var * (nA(ui * 9 + ti * 40) - 0.5) * 2;
				c = [f.rgb[0] * s * v, f.rgb[1] * s * v, f.rgb[2] * s * v];
				if (f.rgb[0] < 80) { var lift = Math.max(0, s - 1) * (f.lift || 90); c[0] += lift; c[1] += lift * 0.96; c[2] += lift * 0.9; }   // black still catches the light on an edge
			} else if (f.kind === 'wood') {
				var wob = (nA(ui * 0.55) - 0.5) * 0.9 + (nB(ui * 2.3) - 0.5) * 0.12;                 // the grain wanders along the length
				var g = nC((ti + wob * 0.12) * f.lines * 2.1) * 0.6 + nB((ti + wob * 0.2) * f.lines * 6.3 + 40) * 0.4;
				g = Math.pow(g, 1.6); var pore = nA(ui * 30 + ti * 300) > 0.86 ? 0.06 : 0, band = (nD(ui * 0.21 + ti * 0.6) - 0.5) * 0.10;
				var k = clamp(g * f.grain + pore, 0, 1);
				c = [lerp(f.rgb[0], f.dark[0], k) * s * (1 + band), lerp(f.rgb[1], f.dark[1], k) * s * (1 + band), lerp(f.rgb[2], f.dark[2], k) * s * (1 + band)];
			} else if (f.kind === 'metal') {                                  // brushed metal: fine lines along the length, a soft band of light across
				var br = 1 + (nA(ti * 260 + 3) - 0.5) * 0.07 + (nB(ti * 90 + ui * 0.3) - 0.5) * 0.04, glow = 1 + 0.16 * Math.sin(Math.PI * tt) * (up > 0 ? 1.2 : up < 0 ? 0.5 : 0.85) - 0.06;
				var sm2 = 1 + (s - 1) * 1.5; c = [f.rgb[0] * sm2 * br * glow, f.rgb[1] * sm2 * br * glow, f.rgb[2] * sm2 * br * glow];
			} else {                                                         // leaf: a bright metal, laid in squares whose joins just show
				var leaf = Math.floor(u / leafLen), lr = rnd(seed * 31 + leaf * 7 + (horiz ? 1 : 2))(), join = Math.abs(u - Math.round(u / leafLen) * leafLen) / ppi;
				var mott = (n2(ui * 0.9, ti * 0.9 + leaf * 3.7) - 0.5) * 0.07 + (n2(ui * 5.1 + 9, ti * 5.1) - 0.5) * 0.035 + (lr - 0.5) * 0.035;   // hand-laid leaf is never quite even
				var plain = pname === 'panel' || pname === 'flat' || pname === 'gallery';
				var sm = 1 + (s - 1) * (plain ? 1.7 : 1.25), sheen = plain ? 0.07 * Math.sin(Math.PI * clamp((tt - 0.22) / 0.6, 0, 1)) * (up > 0 ? 1.5 : up < 0 ? 0.2 : 0.8) + (up > 0 ? 0.03 : up < 0 ? -0.05 : 0) : (up > 0 ? 0.03 : up < 0 ? -0.04 : 0);   // metal: the wide panel mirrors the bright room above it
				var m = (sm - 0.40) / 1.0 + sheen + mott - (join < 0.02 ? 0.04 * (1 - join / 0.02) : 0);
				c = ramp(f.stops, m);
			}
			var o = (y * w + x) * 4; d[o] = clamp(c[0], 0, 255); d[o + 1] = clamp(c[1], 0, 255); d[o + 2] = clamp(c[2], 0, 255); d[o + 3] = 255;
		}
		return img;
	}
	function toCanvas(img) { var c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0); return c; }

	/* ---------- the frame alone, straight on. The painting shows through the middle ---------- */
	function build(spec, step, wIn, hIn, ppi) {
		var Win = spec.widths[step], m = OVF.margin(spec, step), floater = spec.type === 'floater';
		var OW = Math.max(4, Math.round((wIn + 2 * m) * ppi)), OH = Math.max(4, Math.round((hIn + 2 * m) * ppi)), f = Math.max(1, Math.round(Win * ppi));
		if (2 * f > Math.min(OW, OH) - 2) f = Math.max(1, Math.floor((Math.min(OW, OH) - 2) / 2));
		var c = document.createElement('canvas'); c.width = OW; c.height = OH; var g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		if (floater) {                                                                        // the dark channel the canvas floats in; it reaches a hair under the painting's edge, so the wall never shows between
			var gap = Math.round(GAP * ppi), hx = f + gap - 1;
			g.fillStyle = 'rgb(16,15,14)'; g.fillRect(f - 1, f - 1, OW - 2 * f + 2, OH - 2 * f + 2);
			var gl = g.createLinearGradient(0, f, 0, OH - f); gl.addColorStop(0, 'rgba(0,0,0,.55)'); gl.addColorStop(0.5, 'rgba(60,56,52,.35)'); gl.addColorStop(1, 'rgba(0,0,0,.2)');
			g.fillStyle = gl; g.fillRect(f, f, gap, OH - 2 * f); g.fillRect(OW - f - gap, f, gap, OH - 2 * f);   // the two side channels catch a little light from above
			if (OW - 2 * hx > 6 && OH - 2 * hx > 6) g.clearRect(hx + 2.5, hx + 2.5, OW - 2 * hx - 5, OH - 2 * hx - 5);
		} else {                                                                              // the frame's inner edge throws a slim shadow on the painting: from above, as on the wall
			var lipH = Math.max(1.5, (spec.profile === 'gallery' ? 0.14 : spec.profile === 'metal' ? 0.07 : 0.2 * Win / 3 + 0.1) * ppi), ix = f, iy = f, iw = OW - 2 * f, ih = OH - 2 * f, sh;
			sh = g.createLinearGradient(0, iy, 0, iy + lipH * 1.25); sh.addColorStop(0, 'rgba(0,0,0,.42)'); sh.addColorStop(0.75, 'rgba(0,0,0,.34)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
			g.fillStyle = sh; g.fillRect(ix, iy, iw, lipH * 1.25);
			[[ix, 1], [ix + iw, -1]].forEach(function (s) { var q = g.createLinearGradient(s[0], 0, s[0] + s[1] * lipH * 0.45, 0); q.addColorStop(0, 'rgba(0,0,0,.26)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(s[1] > 0 ? s[0] : s[0] - lipH * 0.45, iy, lipH * 0.45, ih); });
		}
		// the four lengths: the sides first, whole; then top and bottom cut at 45 degrees over them
		var seed = 11 + step * 5 + spec.name.length * 3;
		g.drawImage(toCanvas(railPixels(spec, Win, OH, f, ppi, 'L', seed + 1)), 0, 0);
		g.drawImage(toCanvas(railPixels(spec, Win, OH, f, ppi, 'R', seed + 2)), OW - f, 0);
		[['T', 0, [[0, 0], [OW, 0], [OW - f, f], [f, f]]], ['B', OH - f, [[f, OH - f], [OW - f, OH - f], [OW, OH], [0, OH]]]].forEach(function (R, n) {
			g.save(); g.beginPath(); R[2].forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); g.clip();
			g.drawImage(toCanvas(railPixels(spec, Win, OW, f, ppi, R[0], seed + 3 + n)), 0, R[1]); g.restore();
		});
		// the mitres: a hair of a line where the lengths meet
		var face = FIN[spec.face];
		g.strokeStyle = face.kind === 'leaf' || face.kind === 'metal' ? 'rgba(40,24,0,.28)' : face.rgb[0] < 80 ? 'rgba(0,0,0,.5)' : 'rgba(40,28,16,.26)'; g.lineWidth = Math.max(0.6, ppi / 44);
		[[0, 0, f, f], [OW, 0, OW - f, f], [0, OH, f, OH - f], [OW, OH, OW - f, OH - f]].forEach(function (mm) { g.beginPath(); g.moveTo(mm[0], mm[1]); g.lineTo(mm[2], mm[3]); g.stroke(); });
		return c;
	}
	/* The picture is made in one of three finenesses and the last few are kept, so dragging the painting never makes it again.
	   A thin frame is always made fine enough to have four pixels across its face: shrunk, it becomes the hair of a line it is. */
	var kept = [];
	OVF.picture = function (spec, step, wIn, hIn, ppi) {
		var need = Math.max(ppi || 0, 4 / spec.widths[step]), tier = need <= 11 ? 11 : need <= 22 ? 22 : 44, m = OVF.margin(spec, step);
		var long = (Math.max(wIn, hIn) + 2 * m) * tier; if (long > 3000) tier = tier * 3000 / long;
		var key = [spec.id, step, wIn.toFixed(3), hIn.toFixed(3), tier.toFixed(2)].join('|'), i;
		for (i = 0; i < kept.length; i++) if (kept[i].key === key) { var hit = kept.splice(i, 1)[0]; kept.push(hit); return hit; }
		var pic = { key: key, canvas: build(spec, step, wIn, hIn, tier), cache: {} };
		kept.push(pic); while (kept.length > 3) { var old = kept.shift(); old.canvas.width = old.canvas.height = 1; old.cache = {}; }
		return pic;
	};

	/* ---------- a corner sample for the tray: the upper left corner of this painting on a pale wall ---------- */
	OVF.sample = function (art, wIn, hIn, spec, step, wpx, hpx, wide) {
		var c = document.createElement('canvas'); c.width = wpx; c.height = hpx; var g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		var wall = g.createLinearGradient(0, 0, 0, hpx); wall.addColorStop(0, '#E9E6E0'); wall.addColorStop(1, '#DFDBD4'); g.fillStyle = wall; g.fillRect(0, 0, wpx, hpx);
		var ppi = wpx / wide, x0 = Math.round(wpx * 0.2), y0 = Math.round(hpx * 0.24), m = spec ? OVF.margin(spec, step) : 0;
		var vw = Math.min(wIn, wide * 1.2), vh = Math.min(hIn, wide), src = art.canvas, sp = src.width / wIn;      // only as much of the painting as the sample can show
		var deep = ((spec ? deeper(spec) : 0) + 1.5) * ppi;
		g.fillStyle = 'rgba(20,16,12,.16)'; g.fillRect(x0 - deep * 0.32, y0 + deep * 0.3, deep * 0.32, (vh + 2 * m) * ppi);   // the slight shadow down the side: a plain firm shape
		g.drawImage(src, 0, 0, Math.min(src.width, vw * sp), Math.min(src.height, vh * sp), x0 + m * ppi, y0 + m * ppi, vw * ppi, vh * ppi);
		if (spec) { var f = build(spec, step, vw, vh, ppi); g.drawImage(f, x0, y0); f.width = f.height = 1; }
		return c;
	};

	root.OVF = OVF;
})(typeof window !== 'undefined' ? window : this);
