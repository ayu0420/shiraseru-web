const fishingMapStyle = [
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [
      { color: "#1976d2" }, // 明るめの海色
    ],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#e5e5e5" }], // 明るい灰色でコントラストを弱める
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "poi",
    elementType: "labels",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "administrative",
    elementType: "geometry",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "transit",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "landscape.natural.terrain",
    stylers: [{ visibility: "off" }],
  }
];

export default fishingMapStyle;