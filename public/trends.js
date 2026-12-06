(function () {
  var KP = "Use the supplied photo as the identity reference: keep the person's face, facial features, skin tone and hairstyle recognizable. ";
  var PHOTO = " Photorealistic, high detail, no text, no watermark, no logos.";
  var ART = " High detail, clean composition, no text, no watermark, no logos.";
  var X = [];
  function add(end, list) {
    list.forEach(function (x) { X.push({ c: "Тренды", e: x[0], n: x[1], p: KP + x[2] + end, photo: true }); });
  }

  add(PHOTO, [
    ["🧸","Коллекционная фигурка","The person as a collectible action figure sealed in a toy blister pack on a cardboard backing, glossy plastic, tiny accessories beside the figure, studio product photo, generic packaging without any brand."],
    ["🎞","Кадр на плёнке","A grainy candid photo shot on expired 35mm film, halation around highlights, slightly faded colors, imperfect natural framing."],
    ["📼","Камкордер 2000-х","Y2K camcorder look, soft low-resolution video frame, flash glare, saturated colors, casual party mood."],
    ["⚡","Вспышка 80-х","1980s instant flash portrait, harsh direct flash, retro clothing, vivid colors, slightly grainy."],
    ["🎬","Постер фильма","Cinematic movie poster composition with the person as the lead, dramatic lighting, epic background, large empty space for a title."],
    ["❄️","Портрет в снегу","Portrait in falling snow, frost on eyelashes and hair, cold blue light, warm breath, shallow depth of field."],
    ["🎄","В ёлочном шаре","The person inside a large glass Christmas ornament hanging on a decorated tree, tiny snowy scene, reflective glass, warm bokeh lights."]
  ]);

  add(ART, [
    ["😄","Карикатура","Funny caricature, exaggerated head and features, big expressive face, bold colors, hand-drawn style, keep the likeness."],
    ["✨","Чиби-стикер","Cute chibi sticker of the person, big head, small body, thick white sticker border, flat bright colors, transparent-style plain background."],
    ["🎮","Постер видеоигры про мегаполис","Stylized open-world video game poster illustration in a sunny crime-drama metropolis, bold outlines, saturated colors, the person as a main character in the foreground, game loading-screen style, original design."],
    ["📬","Советская открытка","Vintage Soviet-style greeting postcard illustration, warm gouache paint look, optimistic mood, decorative frame, no text."],
    ["📚","Коллаж-скрапбук","Scrapbook collage with torn paper, tape, stickers and doodles around the person, handmade layered look, playful colors."]
  ]);

  window.TPL_TOP = X;
  window.CATS_FIRST = [["Тренды", "🔥"]];
})();