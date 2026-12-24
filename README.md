<table align="center"><tr><td align="center"><img src="docs/computer.webp" alt="On View on a computer: a painting over a sofa in a living room, with the rooms to choose from beside it" width="420"><br><sub>On a computer</sub></td><td align="center"><img src="docs/phone.webp" alt="On View on a phone: a painting over a leather sofa, with Painting smaller, Painting bigger and Save the picture under it" width="200"><br><sub>On a phone</sub></td></tr></table>

<h1 align="center">On View</h1>

<p align="center"><b>See your painting on a wall, at its real size.</b></p>

<p align="center"><a href="https://unfunded.ai/on-view/"><b>unfunded.ai/on-view</b></a> · <a href="https://unfunded.ai/on-view/setup/">How to use it</a> · Phone, tablet or computer · Works offline</p>

---

A collector wants to know how big the painting really is, and how it would look in a room. Putting a painting into a photo of a room by hand takes long, and the size is easy to get wrong.

**Add a photo of your painting and type its size.** On View hangs it at its real size in one of 112 rooms, or on a photo of your own wall. Save the picture and send it.

Your photos never leave your device. No account, no watermark.

## What it does

- **Real size.** Every room was measured, so the painting is as big next to the sofa, the chairs and the doors as it will be in real life.
- **112 rooms.** Living rooms, bedrooms, dining rooms, home offices, cafés, galleries, art studios and walls seen up close.
- **Your own wall.** Take a photo of a wall and the painting goes on it at once, sized by eye. For the exact size, mark two points on it and type how far apart they are.
- **Frames.** Show a buyer how the painting looks framed. Each frame is drawn at its real width, and it is in the picture you save.
- **True color.** One press takes a lamp’s yellow out of the photo.
- **Straight by itself.** A crooked photo of the painting is made straight and square first, with the engine from Squared.
- **The room's light.** The painting takes on the light of the room and casts a soft shadow. Things in front of the wall, like a chair, stay in front of the painting.
- **Move it.** Drag the painting with a finger or the mouse, or use the arrow keys.
- **Change its size by hand.** If it looks off, Painting bigger and Painting smaller change it 5% a tap, up to 20%, or pull a corner. Back to real size is one tap. On your own wall sized by eye, 10% a tap.
- **English or Spanish,** with 25 answers you can search.

## Use it

At [unfunded.ai/on-view](https://unfunded.ai/on-view/). On a phone, put it on your Home Screen. The app and every room you have opened once then work without internet.

Or from this folder: download it (green **Code** button, then **Download ZIP**) and unzip it. On View needs a web address to read its rooms, so run `python3 -m http.server` in the folder and open `http://localhost:8000/OnView.html`.

## What is here

Plain JavaScript. No framework, no build step, no AI service, no outside code at all.

- `on-view-render.js` puts the painting on the wall. Each room has a camera worked out from its measurements, which says where the painting's corners land, so it is shown at its real size. It also brings in the room's light, the shadow and whatever stands in front of the wall.
- `on-view-frames.js` draws the frames.
- `squared.js` is the engine from [Squared](https://github.com/unfunded-ai/squared): it finds the painting in your photo and makes it straight and square.
- `on-view-app.js` is the screens. `on-view-es.js` is the Spanish. `on-view-help.js` is the help. `on-view.css` is the look. `sw.js` keeps the app's own files for offline use, and a room's files the first time the room is used. Photos are never stored.
- `rooms/` holds the 112 rooms, listed in `rooms.json`. Each room has its picture, a small copy for the list, its light (a small, soft picture of how bright the wall is) and a file with its name in English and Spanish and its camera. Some also have what stands in front of the wall, cut out.
- On unfunded.ai itself, Cloudflare counts page views, without cookies, and opening On View or saving a picture asks for one empty address (`/opened/on-view`, `/count/on-view-picture`), so both can be counted. Nothing about you or the photos is in it. A copy anywhere else does neither. How unfunded.ai counts: [Privacy](https://unfunded.ai/license/#privacy).

The rooms were made with AI, by ChatGPT and Gemini, then measured one by one. The example painting shows a made-up artist and was made with AI.

---

<p align="center"><a href="https://unfunded.ai/on-view/"><b>unfunded.ai/on-view</b></a> · <a href="https://unfunded.ai/apps/">All the apps</a> · <a href="https://unfunded.ai/journal/">Journal</a> · <a href="LICENSE">License</a></p>

<p align="center">Free for artists (PolyForm Noncommercial 1.0.0, with one added permission): use it to show and sell your own work; read it, change it, share it, just don't sell the app.<br>Made at <a href="https://unfunded.ai"><b>unfunded.ai</b></a>. Real software by one person. AI writes the code: <a href="https://unfunded.ai/about/">how it is made</a>.</p>
