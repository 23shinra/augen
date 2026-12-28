/** Ленты галереи: каждая едет по кругу, соседние — в разные стороны. ratio — пропорции файла. */
export const galleryRows: { src: string; ratio: number; alt: { ru: string; en: string } }[][] = [
  [
    { src: "/media/portrait.jpg", ratio: 1400 / 1750, alt: { ru: "Портрет в холодном свете", en: "Portrait in cold light" } },
    { src: "/media/concrete.jpg", ratio: 1800 / 1200, alt: { ru: "Стеклянный фасад", en: "Glass facade" } },
    { src: "/media/gallery/reflection.jpg", ratio: 1280 / 1920, alt: { ru: "Гора, отражённая в озере", en: "Mountain reflected in a lake" } },
    { src: "/media/room.jpg", ratio: 1600 / 844, alt: { ru: "Гостиная с высоким окном", en: "Living room with a tall window" } },
    { src: "/media/gallery/headlight.jpg", ratio: 1280 / 854, alt: { ru: "Голубой ретроавтомобиль", en: "Pale blue vintage car" } },
    { src: "/media/still.jpg", ratio: 1400 / 2100, alt: { ru: "Стол у белой стены", en: "Table against a white wall" } },
    { src: "/media/gallery/stacks.jpg", ratio: 1280 / 850, alt: { ru: "Скалы в море", en: "Sea stacks" } },
    { src: "/media/cloth.jpg", ratio: 1400 / 933, alt: { ru: "Одежда на вешалке", en: "Clothes on a rail" } },
  ],
  [
    { src: "/media/gallery/ripples.jpg", ratio: 1280 / 851, alt: { ru: "Рассвет на горном озере", en: "Dawn on a mountain lake" } },
    { src: "/media/face.jpg", ratio: 1400 / 2100, alt: { ru: "Портрет в свитере", en: "Portrait in a sweater" } },
    { src: "/media/gallery/corner.jpg", ratio: 1280 / 853, alt: { ru: "Кресла в углу", en: "Chairs in a corner" } },
    { src: "/media/fashion.jpg", ratio: 1400 / 1938, alt: { ru: "Жёлтый костюм на солнце", en: "Yellow outfit in the sun" } },
    { src: "/media/living.jpg", ratio: 1600 / 1200, alt: { ru: "Гостиная в утреннем свете", en: "Living room in morning light" } },
    { src: "/media/gallery/havana.jpg", ratio: 1280 / 602, alt: { ru: "Жёлтое такси в Гаване", en: "Yellow taxi in Havana" } },
    { src: "/media/gallery/surf.jpg", ratio: 1280 / 1707, alt: { ru: "Сёрфер у скал", en: "Surfer by the rocks" } },
    { src: "/media/chair.jpg", ratio: 1600 / 1067, alt: { ru: "Кресла у перегородки", en: "Chairs by a partition" } },
  ],
  [
    { src: "/media/lake.jpg", ratio: 1800 / 1200, alt: { ru: "Лодка на бирюзовом озере", en: "Boat on a turquoise lake" } },
    { src: "/media/gallery/eames.jpg", ratio: 1280 / 883, alt: { ru: "Чёрное кресло", en: "Black chair" } },
    { src: "/media/dune.jpg", ratio: 1800 / 2700, alt: { ru: "Хребет на рассвете", en: "Ridge at dawn" } },
    { src: "/media/red.jpg", ratio: 1400 / 933, alt: { ru: "Круглые очки у жёлтой стены", en: "Round glasses by a yellow wall" } },
    { src: "/media/gallery/duffel.jpg", ratio: 1280 / 853, alt: { ru: "Кожаная сумка у кресла", en: "Leather bag by a chair" } },
    { src: "/media/gallery/rock.jpg", ratio: 1280 / 960, alt: { ru: "Скала на закате", en: "Rock at sunset" } },
    { src: "/media/white.jpg", ratio: 1600 / 1068, alt: { ru: "Комната с синим диваном", en: "Room with a blue sofa" } },
    { src: "/media/fog.jpg", ratio: 1800 / 1072, alt: { ru: "Туман над долиной", en: "Fog over a valley" } },
  ],
];

export const gallery = galleryRows.flat();

export const capabilityMedia = [
  { id: "text", before: "", after: "/media/concrete.jpg" },
  { id: "edit", before: "/media/pairs/edit-before.jpg", after: "/media/pairs/edit-after.jpg" },
  { id: "object", before: "/media/pairs/object-before.jpg", after: "/media/pairs/object-after.jpg" },
  { id: "quality", before: "/media/pairs/quality-before.jpg", after: "/media/pairs/quality-after.jpg" },
] as const;
