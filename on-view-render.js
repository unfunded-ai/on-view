/* On View · the room renderer. It hangs a painting on the back wall of a room picture at its real size, with its shadow,
   the room's light and whatever stands in front of the wall. The same sums as tools/on-view/hang.py and try_room.py,
   so the browser draws what was approved there. Everything happens on this device.

   OV.camera(room)                     the room's camera (or a flat one for a wall photo measured with two dots)
   OV.place(room, size, pos)           where the painting's corners land, in room pixels
   OV.render(target, room, art, size, pos, scale, region)
       target   a 2D canvas context the size of the room times scale (the big view, a small room in the grid, the saved picture)
       room     { img, json, light (ImageData of the light picture), front (img or null), small (true when img is the small room) }
       art      { canvas } the painting, straightened, any size; its shape is stretched to the size, as in hang.py
       size     { w, h, d } in metres;  pos { x, z }: the middle of the painting on the wall, in metres
       region   optional [x0, y0, x1, y1] in target pixels: only that part is drawn again (dragging)
       base     optional canvas the size of the target that holds the room alone: the clean room is read from it
       frame    optional, a frame round the painting: { m, side, picture(pxPerMetre) }. size is then the size of painting and frame
                together; m is how far the painting's edge is inside the outer edge (metres); side is the colour of the frame's
                sides; picture gives the frame alone with a see-through middle ({ canvas, cache }), which is laid over the painting.
                Without a frame nothing here is different from before.
       Returns the part of the target the painting, its sides and its shadow touched: [x0, y0, x1, y1].          */
(function (root) {
	'use strict';
	var OV = {};

	/* ---------- light: the sums are done in linear light, as hang.py ---------- */
	var TO_LIN = new Float32Array(256), LIN_N = 4096, TO_SRGB = new Uint8ClampedArray(LIN_N + 1), i;
	for (i = 0; i < 256; i++) { var c = i / 255; TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
	for (i = 0; i <= LIN_N; i++) { var l = i / LIN_N; TO_SRGB[i] = Math.round((l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055) * 255); }
	function srgb(l) { return l <= 0 ? 0 : l >= 1 ? 255 : TO_SRGB[(l * LIN_N + 0.5) | 0]; }
	OV.toLin = TO_LIN; OV.srgb = srgb;

	/* ---------- the camera: world metres, the back wall is y = 0, x along it, z up, the room at y < 0 ---------- */
	OV.camera = function (j) {
		if (j.flat) {                                   // a wall photo measured with two dots: so many pixels per metre, straight on
			var p = j.flat;
			return { flat: true, W: j.W, H: j.H, C: [p.u0 / p.ppm, -1e3, 0],
				project: function (x, y, z) { return [p.u0 + x * p.ppm, p.v0 - z * p.ppm]; },
				onWall: function (u, v) { return [(u - p.u0) / p.ppm, (p.v0 - v) / p.ppm]; } };
		}
		var f = j.f, cu = j.cu, cv = j.cv, R = j.R, C = j.C;
		return { W: j.W, H: j.H, C: C,
			project: function (x, y, z) {
				var dx = x - C[0], dy = y - C[1], dz = z - C[2];
				var q0 = R[0][0] * dx + R[0][1] * dy + R[0][2] * dz, q1 = R[1][0] * dx + R[1][1] * dy + R[1][2] * dz, q2 = R[2][0] * dx + R[2][1] * dy + R[2][2] * dz;
				return [cu + f * q0 / q2, cv + f * q1 / q2];
			},
			onWall: function (u, v) {
				var a = (u - cu) / f, b = (v - cv) / f;
				var d0 = a * R[0][0] + b * R[1][0] + R[2][0], d1 = a * R[0][1] + b * R[1][1] + R[2][1], d2 = a * R[0][2] + b * R[1][2] + R[2][2];
				var t = -C[1] / d1; return [C[0] + t * d0, C[2] + t * d2];
			} };
	};

	/* where the painting's front corners land (top left, top right, bottom right, bottom left), in room pixels (pixel centres) */
	OV.place = function (cam, size, pos) {
		var L = pos.x - size.w / 2, R = pos.x + size.w / 2, T = pos.z + size.h / 2, B = pos.z - size.h / 2, y = -size.d;
		return [cam.project(L, y, T), cam.project(R, y, T), cam.project(R, y, B), cam.project(L, y, B)];
	};

	/* ---------- the shadow: one rule for every room ----------
	   The light comes from straight above, so the shadow falls straight down, with a slight shadow down both sides. The canvas hangs ON
	   the wall: its shadow starts at its bottom edge, is as deep as the canvas is thick, and has a firm edge. A long or a blurred shadow is what a thing hanging in front
	   of the wall throws: never draw one, and never make the shadow stronger by making it wider.
	   A rectangle blurred with a Gaussian is the product of two differences of the normal distribution. */
	function erf(x) {                                   // Abramowitz and Stegun 7.1.26, good to 1.5e-7
		var s = x < 0 ? -1 : 1; x = Math.abs(x);
		var t = 1 / (1 + 0.3275911 * x), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
		return s * y;
	}
	function band(a, lo, hi, sigma) { var k = 1 / (sigma * Math.SQRT2); return 0.5 * (erf((a - lo) * k) - erf((a - hi) * k)); }
	function shadowParts(size, pos) {
		var w = size.w, h = size.h, d = size.d, min = 0.6 / 360;
		var L = pos.x - w / 2, R = pos.x + w / 2, T = pos.z + h / 2, B = pos.z - h / 2;
		var side = d * 0.32, soft = Math.max(min, d * 0.13);
		return [{ x0: L, x1: R, z0: B - d * 0.1, z1: T - d * 0.1, s: Math.max(min, d * 0.12), k: 0.3 },     // the fine dark line where canvas meets wall
		        { x0: L, x1: R, z0: B - d, z1: T - d, s: Math.max(min, d * 0.15), k: 0.5 },                // the shadow itself: straight down, as deep as the canvas is thick
		        { x0: L - side, x1: L, z0: B - d * 0.9, z1: T - d * 0.3, s: soft, k: 0.34 },                // a slight shadow down the left side
		        { x0: R, x1: R + side, z0: B - d * 0.9, z1: T - d * 0.3, s: soft, k: 0.34 }];               // and down the right side
	}
	OV.shadowReach = function (size) { return size.d * 2.1 + size.d * 2.0 * 3 + 0.01; };   // how far round the painting the shadow can still be seen

	/* ---------- the room's light ----------
	   For each pixel of the light picture (1/16 of the room, already blurred): how bright the wall is there compared with a white wall
	   in full light (lum / wall_white), and a little of the light's colour ((colour / lum) to the power 0.5, kept within 0.7 to 1.4),
	   as hang.py. Worked out once per room, then read between those pixels for every pixel of the painting. */
	function factors(room) {
		if (room.fac) return room.fac;
		var L = room.light, n = L.width * L.height, d = L.data, F = new Float32Array(n * 3), white = room.json.wall_white || 0.86, tint = room.json.tint !== false, t, c;
		for (t = 0; t < n; t++) {
			var r = TO_LIN[d[t * 4]], g = TO_LIN[d[t * 4 + 1]], b = TO_LIN[d[t * 4 + 2]], lum = 0.2126 * r + 0.7152 * g + 0.0722 * b, m = lum / white, inv = 1 / Math.max(lum, 1e-4), ch = [r, g, b];
			for (c = 0; c < 3; c++) { var col = tint ? Math.sqrt(ch[c] * inv) : 1; F[t * 3 + c] = m * (col < 0.7 ? 0.7 : col > 1.4 ? 1.4 : col); }
		}
		room.fac = F; return F;
	}
	function lightAt(room, cam, uFull, vFull, out) {
		var L = room.light, lw = L.width, lh = L.height, F = factors(room);
		var x = (uFull + 0.5) * lw / cam.W - 0.5, y = (vFull + 0.5) * lh / cam.H - 0.5;
		if (x < 0) x = 0; if (y < 0) y = 0; if (x > lw - 1) x = lw - 1; if (y > lh - 1) y = lh - 1;
		var x0 = x | 0, y0 = y | 0, x1 = Math.min(lw - 1, x0 + 1), y1 = Math.min(lh - 1, y0 + 1), fx = x - x0, fy = y - y0;
		var a = (y0 * lw + x0) * 3, b = (y0 * lw + x1) * 3, e = (y1 * lw + x0) * 3, g = (y1 * lw + x1) * 3;
		for (var c = 0; c < 3; c++) out[c] = (F[a + c] * (1 - fx) + F[b + c] * fx) * (1 - fy) + (F[e + c] * (1 - fx) + F[g + c] * fx) * fy;
		return out;
	}

	/* ---------- the painting, shrunk in halving steps so it never shimmers ---------- */
	function shrunk(art, maxW) {
		art.cache = art.cache || {};
		var c = art.canvas, key;
		while (c.width > maxW * 2) {
			key = (c.width >> 1) + 'x' + (c.height >> 1);
			if (!art.cache[key]) {
				var n = document.createElement('canvas'); n.width = Math.max(1, c.width >> 1); n.height = Math.max(1, c.height >> 1);
				var g = n.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, n.width, n.height);
				art.cache[key] = n;
			}
			c = art.cache[key];
		}
		return c;
	}
	function strip(src, side, n) {                     // the painting carried round the side: its outer strip, mirrored (hang.py edge 'around')
		var w = src.width, h = src.height, c = document.createElement('canvas'), g = c.getContext('2d');
		if (side === 'L' || side === 'R') { c.width = n; c.height = h; g.translate(n, 0); g.scale(-1, 1); g.drawImage(src, side === 'L' ? 0 : w - n, 0, n, h, 0, 0, n, h); }
		else { c.width = w; c.height = n; g.translate(0, n); g.scale(1, -1); g.drawImage(src, 0, side === 'T' ? 0 : h - n, w, n, 0, 0, w, n); }
		return c;
	}
	function plain(colour) { var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 4; g.fillStyle = colour; g.fillRect(0, 0, 4, 4); return c; }   // a frame's side: its own finish
	/* draw an image onto four corners. Two triangles, each exact (a canvas can only shear, not bend). For the front of the
	   painting one triangle pair is the same as one transform here: the rooms are straight on. */
	function quad(g, img, q, whole) {
		var w = img.width, h = img.height;
		function tri(s0, s1, s2, d0, d1, d2) {
			var den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
			var a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
			var c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
			var b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
			var d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
			var e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - d * s0[1];
			g.save(); g.beginPath(); g.moveTo(d0[0], d0[1]); g.lineTo(d1[0], d1[1]); g.lineTo(d2[0], d2[1]); g.closePath(); g.clip();
			g.transform(a, b, c, d, e, f); g.drawImage(img, 0, 0); g.restore();
		}
		if (whole) {                                    // one transform from three corners: no seam
			var s0 = [0, 0], s1 = [w, 0], s2 = [0, h];
			var den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
			var a = ((q[1][0] - q[0][0]) * h) / den, b = ((q[1][1] - q[0][1]) * h) / den, c = ((q[3][0] - q[0][0]) * w) / den, d = ((q[3][1] - q[0][1]) * w) / den;
			g.save(); g.transform(a, b, c, d, q[0][0], q[0][1]); g.drawImage(img, 0, 0); g.restore();
			return;
		}
		g.save(); g.beginPath(); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.lineTo(q[2][0], q[2][1]); g.lineTo(q[3][0], q[3][1]); g.closePath(); g.clip();
		tri([0, 0], [w, 0], [w, h], q[0], q[1], q[2]); tri([0, 0], [w, h], [0, h], q[0], q[2], q[3]); g.restore();
	}

	/* ---------- one picture ---------- */
	OV.render = function (target, room, art, size, pos, scale, region, base, frame) {
		var j = room.json, cam = room.cam || (room.cam = OV.camera(j.camera));
		var W = Math.round(cam.W * scale), H = Math.round(cam.H * scale);
		var light = j.light_side || 'none', d = size.d;
		// the part of the picture that changes: the painting, its sides and its shadow
		var reach = OV.shadowReach(size), cs = [], q = OV.place(cam, size, pos);
		[[pos.x - size.w / 2 - reach, pos.z + size.h / 2 + reach], [pos.x + size.w / 2 + reach, pos.z + size.h / 2 + reach],
		 [pos.x + size.w / 2 + reach, pos.z - size.h / 2 - reach], [pos.x - size.w / 2 - reach, pos.z - size.h / 2 - reach]].forEach(function (p) { cs.push(cam.project(p[0], 0, p[1])); });
		q.forEach(function (p) { cs.push(p); });
		var bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
		cs.forEach(function (p) { bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); });
		var x0 = Math.max(0, Math.floor(bx0 * scale) - 2), y0 = Math.max(0, Math.floor(by0 * scale) - 2), x1 = Math.min(W, Math.ceil(bx1 * scale) + 3), y1 = Math.min(H, Math.ceil(by1 * scale) + 3);
		var touched = [x0, y0, x1, y1];
		if (region) { x0 = Math.min(x0, region[0]); y0 = Math.min(y0, region[1]); x1 = Math.max(x1, region[2]); y1 = Math.max(y1, region[3]); x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1); }
		var rw = x1 - x0, rh = y1 - y0;
		if (rw <= 0 || rh <= 0) return touched;
		// the room as it is, in that part: from a canvas that already holds the whole room at this size (base), or drawn here
		var clean;
		if (base) clean = (base.getContext ? base.getContext('2d') : base).getImageData(x0, y0, rw, rh);
		else {
			target.save(); target.setTransform(1, 0, 0, 1, 0, 0);
			target.imageSmoothingEnabled = true; target.imageSmoothingQuality = 'high';
			var roomScale = room.small ? scale * cam.W / room.img.width : scale;
			target.drawImage(room.img, x0 / roomScale, y0 / roomScale, rw / roomScale, rh / roomScale, x0, y0, rw, rh);
			target.restore();
			clean = target.getImageData(x0, y0, rw, rh);
		}
		if (touched[2] <= touched[0] || touched[3] <= touched[1]) { target.putImageData(clean, x0, y0); return touched; }
		var out = new Float32Array(rw * rh * 3), bd = clean.data, k, n = rw * rh;
		for (k = 0; k < n; k++) { out[k * 3] = TO_LIN[bd[k * 4]]; out[k * 3 + 1] = TO_LIN[bd[k * 4 + 1]]; out[k * 3 + 2] = TO_LIN[bd[k * 4 + 2]]; }

		// 1 · the shadow, in linear light: the room darkened by 1 - s
		var parts = shadowParts(size, pos), np = parts.length, xs = new Float32Array(rw * np), zs = new Float32Array(rh * np), u, v, p;
		var wallOf = function (uu, vv) { return cam.onWall(uu, vv); };
		for (u = 0; u < rw; u++) { var wx = wallOf((x0 + u + 0.5) / scale - 0.5, (y0 + rh / 2) / scale)[0]; for (p = 0; p < np; p++) xs[u * np + p] = band(wx, parts[p].x0, parts[p].x1, parts[p].s); }
		for (v = 0; v < rh; v++) { var wz = wallOf((x0 + rw / 2) / scale, (y0 + v + 0.5) / scale - 0.5)[1]; for (p = 0; p < np; p++) zs[v * np + p] = band(wz, parts[p].z0, parts[p].z1, parts[p].s); }
		for (v = 0; v < rh; v++) for (u = 0; u < rw; u++) {
			var keep = 1;
			for (p = 0; p < np; p++) keep *= 1 - parts[p].k * xs[u * np + p] * zs[v * np + p];
			k = (v * rw + u) * 3; out[k] *= keep; out[k + 1] *= keep; out[k + 2] *= keep;
		}

		// 2 · the painting and the sides this camera sees, drawn on a canvas of their own, then lit by the room
		var pc = document.createElement('canvas'); pc.width = rw; pc.height = rh;
		var g = pc.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		g.translate(-x0, -y0);
		var sq = q.map(function (pt) { return [(pt[0] + 0.5) * scale, (pt[1] + 0.5) * scale]; });   // pixel centres to canvas units
		var frontW = Math.hypot(sq[1][0] - sq[0][0], sq[1][1] - sq[0][1]), C = cam.C, pq = sq, fimg = null;
		if (frame) {                                                             // the painting sits inside the frame; the frame's own picture goes over it
			pq = OV.place(cam, { w: size.w - 2 * frame.m, h: size.h - 2 * frame.m, d: size.d }, pos).map(function (pt) { return [(pt[0] + 0.5) * scale, (pt[1] + 0.5) * scale]; });
			fimg = shrunk(frame.picture(frontW / size.w), frontW);
		}
		var img = shrunk(art, frame ? Math.hypot(pq[1][0] - pq[0][0], pq[1][1] - pq[0][1]) : frontW);
		var L = pos.x - size.w / 2, R = pos.x + size.w / 2, T = pos.z + size.h / 2, B = pos.z - size.h / 2;
		var sides = [], ah = img.height, aw = img.width;
		var nx = Math.max(2, Math.round(aw * d / size.w)), nz = Math.max(2, Math.round(ah * d / size.h));
		var lit = light === 'right' ? 0.62 : 1.04, dark = light === 'right' ? 1.04 : 0.62;
		if (!cam.flat) {
			if (C[0] < L) sides.push(['L', [[L, 0, T], [L, -d, T], [L, -d, B], [L, 0, B]], lit]);
			if (C[0] > R) sides.push(['R', [[R, -d, T], [R, 0, T], [R, 0, B], [R, -d, B]], dark]);
			if (C[2] < B) sides.push(['B', [[L, -d, B], [R, -d, B], [R, 0, B], [L, 0, B]], 0.5]);
			if (C[2] > T) sides.push(['T', [[L, 0, T], [R, 0, T], [R, -d, T], [L, -d, T]], 1.05]);
		}
		var shade = new Float32Array(rw * rh), layer = [];
		sides.forEach(function (s) {
			var st = frame ? plain(frame.side) : strip(img, s[0], s[0] === 'L' || s[0] === 'R' ? nx : nz);
			var dq = s[1].map(function (P) { var r = cam.project(P[0], P[1], P[2]); return [(r[0] + 0.5) * scale, (r[1] + 0.5) * scale]; });
			layer.push({ img: st, q: dq, shade: s[2] });
		});
		layer.push({ img: img, q: pq, shade: 1, whole: true });
		if (fimg) layer.push({ img: fimg, q: sq, shade: 1, whole: true });
		var lightCache = new Float32Array(rw * rh * 4), lightDone = new Uint8Array(rw * rh), wl = [0, 0, 0];
		layer.forEach(function (Ly) {
			g.clearRect(x0, y0, rw, rh); quad(g, Ly.img, Ly.q, Ly.whole);
			var pd = g.getImageData(0, 0, rw, rh).data;            // the canvas holds only this part (getImageData ignores the translation)
			for (var t = 0; t < n; t++) {
				var a = pd[t * 4 + 3]; if (!a) continue;
				var al = a / 255, vv = (t / rw) | 0, uu = t - vv * rw, li = t * 4;
				if (!lightDone[t]) {                             // the wall's light and colour here, once per pixel
					lightAt(room, cam, (x0 + uu + 0.5) / scale - 0.5, (y0 + vv + 0.5) / scale - 0.5, wl);
					lightCache[li] = wl[0]; lightCache[li + 1] = wl[1]; lightCache[li + 2] = wl[2];
					lightDone[t] = 1;
				}
				var o = t * 3, sh = Ly.shade;
				out[o] = out[o] * (1 - al) + TO_LIN[pd[t * 4]] * lightCache[li] * sh * al;
				out[o + 1] = out[o + 1] * (1 - al) + TO_LIN[pd[t * 4 + 1]] * lightCache[li + 1] * sh * al;
				out[o + 2] = out[o + 2] * (1 - al) + TO_LIN[pd[t * 4 + 2]] * lightCache[li + 2] * sh * al;
			}
		});
		var res = target.createImageData(rw, rh), rd = res.data;
		for (k = 0; k < n; k++) { rd[k * 4] = srgb(out[k * 3]); rd[k * 4 + 1] = srgb(out[k * 3 + 1]); rd[k * 4 + 2] = srgb(out[k * 3 + 2]); rd[k * 4 + 3] = 255; }

		// 3 · what stands in front of the wall goes back in front, but only where the painting or its shadow changed the room
		if (room.front && j.front) {
			var bx = j.front.box, fx0 = Math.floor(bx[0] * scale), fy0 = Math.floor(bx[1] * scale);
			var fc = document.createElement('canvas'); fc.width = rw; fc.height = rh;
			var fg = fc.getContext('2d'); fg.imageSmoothingEnabled = true; fg.imageSmoothingQuality = 'high';
			fg.drawImage(room.front, bx[0] * scale - x0, bx[1] * scale - y0, bx[2] * scale, bx[3] * scale);
			var fd = fg.getImageData(0, 0, rw, rh).data, touch = new Float32Array(n), tt;
			for (k = 0; k < n; k++) {
				var dm = Math.max(Math.abs(rd[k * 4] - bd[k * 4]), Math.abs(rd[k * 4 + 1] - bd[k * 4 + 1]), Math.abs(rd[k * 4 + 2] - bd[k * 4 + 2]));
				touch[k] = dm >= 8 ? 1 : dm / 8;
			}
			for (v = 0; v < rh; v++) for (u = 0; u < rw; u++) {
				k = v * rw + u; var fa = fd[k * 4 + 3]; if (!fa) continue;
				tt = 0;                                        // the touch, spread by one pixel (hang_behind dilates it)
				for (var dv = -1; dv <= 1; dv++) for (var du = -1; du <= 1; du++) { var uu2 = u + du, vv2 = v + dv; if (uu2 >= 0 && vv2 >= 0 && uu2 < rw && vv2 < rh) tt = Math.max(tt, touch[vv2 * rw + uu2]); }
				if (!tt) continue;
				var A = fa / 255;
				for (var c2 = 0; c2 < 3; c2++) {
					var comp = A * fd[k * 4 + c2] + (1 - A) * rd[k * 4 + c2];
					rd[k * 4 + c2] = bd[k * 4 + c2] + tt * (comp - bd[k * 4 + c2]);
				}
			}
		}
		target.putImageData(res, x0, y0);
		return touched;
	};

	root.OV = OV;
})(typeof window !== 'undefined' ? window : this);
