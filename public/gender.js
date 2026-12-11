(function () {
  var KP = "Use the supplied photo as the identity reference: keep the person's face, facial features, skin tone and hairstyle recognizable. ";
  var END = " Photorealistic, high detail, no text, no watermark, no logos.";
  var X = [];
  function add(g, list) {
    list.forEach(function (x) { X.push({ c: x[0], g: g, e: x[1], n: x[2], p: KP + x[3] + END, photo: true }); });
  }

  add("m", [
    ["Портреты","💼","Босс в офисе","A confident man sitting at a large walnut desk in a corner office on a high floor, wearing a tailored navy suit jacket over a crisp white shirt and a dark silk tie, one hand resting on the desk, a laptop, a leather notebook and a pen in front of him; the camera is slightly to the side at eye level; floor-to-ceiling windows behind him show a city skyline in soft daylight; warm recessed ceiling lights, calm confident look."],
    ["Портреты","🪓","Лесоруб","A rugged man in a plaid flannel shirt beside a wooden cabin in a pine forest, morning mist, warm sunlight."],
    ["Автомобили","🏍","Байкер","A man in a leather jacket next to a classic motorcycle on an empty desert highway at sunset."],
    ["Автомобили","🚘","У спорткара","A man leaning casually on a luxury sports car in front of a modern glass building at dusk, city lights, no visible brand badges."],
    ["Путешествия и локации","✈️","Бизнес-джет","A man in a smart casual outfit stepping out of a private jet on an airfield at sunrise, golden light."],
    ["Путешествия и локации","⛵","На яхте","A man on the deck of a white yacht at sea, sunny day, sparkling water, relaxed pose."],
    ["Путешествия и локации","🎣","Рыбалка на рассвете","A man fishing at a calm misty lake at dawn, outdoor jacket, soft golden light."],
    ["Аватарки и соцсети","🥊","Тренировочный зал","A man in a boxing gym with gloves, dramatic rim light, chalk dust, intense look."],
    ["Кино и постеры","🛡","Рыцарь","A man as a medieval knight in polished armor on a castle courtyard, cinematic overcast light."],
    ["Кино и постеры","🪖","Викинг","A man as a Viking warrior with a fur cloak and braided beard on a rocky fjord shore, stormy sky."],
    ["Кино и постеры","🛩","Лётчик","A man as a vintage pilot with a leather jacket and goggles beside a biplane at an airfield, warm light."],
    ["Мода и журнальные обложки","🎩","Смокинг","A man in a black tuxedo on a red carpet, camera flashes in the background, elegant pose."]
  ]);

  add("f", [
    ["Портреты","☕","Кофейня и книга","A woman with a book and a coffee cup by a window in a cozy cafe, soft daylight, calm smile."],
    ["Портреты","🌷","Цветочная лавка","A woman in a flower shop surrounded by fresh bouquets, bright airy light, gentle smile."],
    ["Портреты","🌸","Весенний сад","A woman in a blooming spring garden, soft pastel light, flowing light dress."],
    ["Мода и журнальные обложки","🎾","Теннисный клуб","A woman in a beige trench coat holding a tennis racket at a clay court in autumn, golden trees behind."],
    ["Мода и журнальные обложки","🐎","Конный клуб","A woman in a classic trench coat standing next to a horse at a countryside stable, soft overcast light."],
    ["Мода и журнальные обложки","👗","Бальное платье","A woman in a flowing ball gown in a grand marble hall, chandelier light, graceful pose."],
    ["Мода и журнальные обложки","🛍","Шопинг в городе","A woman with shopping bags on a stylish city street, trendy outfit, sunny day, bokeh storefronts."],
    ["Мода и журнальные обложки","🧖","Спа-день","A woman in a white robe in a calm luxury spa, candles and towels, soft warm light."],
    ["Путешествия и локации","🥐","Парижское кафе","A woman at a small sidewalk cafe table in Paris with a croissant and coffee, soft morning light."],
    ["Кино и постеры","👑","Принцесса","A woman as a fairy-tale princess in an elegant gown inside a grand castle hall, warm candle light."],
    ["Кино и постеры","🧚","Фея","A woman as a forest fairy with delicate translucent wings in a glowing enchanted forest, soft sparkles."],
    ["Мода и журнальные обложки","🌟","Красная дорожка","A woman standing on a red carpet at a premiere, wearing a floor-length emerald satin evening gown with thin straps and elegant drop earrings, hair styled in soft waves, one hand lightly on her hip, turned three-quarters toward the camera with a calm confident look; a backdrop wall and a row of photographers with flashing cameras behind her; warm flash lighting, night event."],
  ]);

  window.TPL_EXTRA = (window.TPL_EXTRA || []).concat(X);
})();