export const gallery: { src: string; alt: { ru: string; en: string } }[] = [
  { src: "/media/portrait.jpg", alt: { ru: "Портрет в холодном свете", en: "Portrait in cold light" } },
  { src: "/media/concrete.jpg", alt: { ru: "Стеклянный фасад", en: "Glass facade" } },
  { src: "/media/dune.jpg", alt: { ru: "Хребты на рассвете", en: "Ridges at dawn" } },
  { src: "/media/still.jpg", alt: { ru: "Стол у белой стены", en: "Table against a white wall" } },
  { src: "/media/face.jpg", alt: { ru: "Портрет в свитере", en: "Portrait in a sweater" } },
  { src: "/media/room.jpg", alt: { ru: "Гостиная с высоким окном", en: "Living room with a tall window" } },
  { src: "/media/chair.jpg", alt: { ru: "Кресла у перегородки", en: "Chairs by a partition" } },
  { src: "/media/white.jpg", alt: { ru: "Комната с синим диваном", en: "Room with a blue sofa" } },
];

export const capabilityMedia = [
  { id: "text", before: "", after: "/media/concrete.jpg" },
  { id: "edit", before: "/media/pairs/edit-before.jpg", after: "/media/pairs/edit-after.jpg" },
  { id: "object", before: "/media/pairs/object-before.jpg", after: "/media/pairs/object-after.jpg" },
  { id: "quality", before: "/media/pairs/quality-before.jpg", after: "/media/pairs/quality-after.jpg" },
] as const;
