// The listener: lying on their back, head to the right, one arm under the head, the other hand on a book. Ground is y = 0.
window.drawListener = function drawListener(g, theme) {
  const C = {
    night: { ink: '#070d22', trousers: '#1a2a5e', lit: '#8ea4de', top: '#b4412f', topLit: '#e88a6d', skin: '#7a4a35', skinLit: '#b57a58', hair: '#0a1128', curl: '#4a62ac', phones: '#f0d58a', phonesDark: '#b8923f', shoe: '#d9dff2', sock: '#e88a6d', cover: '#f0d58a', leaf: '#dfe5f5' },
    sunset: { ink: '#240d36', trousers: '#40296f', lit: '#f59f86', top: '#e0432c', topLit: '#ffc389', skin: '#9a5336', skinLit: '#f3a16b', hair: '#1f0d33', curl: '#8d58a3', phones: '#ffcf57', phonesDark: '#d98f12', shoe: '#fff3e8', sock: '#ffcf57', cover: '#ffcf57', leaf: '#fff3e8' },
    day: { ink: '#152452', trousers: '#1f3679', lit: '#8fb4ee', top: '#e2492f', topLit: '#ffb08a', skin: '#a9643f', skinLit: '#dd9a6c', hair: '#152042', curl: '#5f86d2', phones: '#ffc53a', phonesDark: '#d98f12', shoe: '#fbfaf7', sock: '#ffc53a', cover: '#ffc53a', leaf: '#fbfaf7' },
  }[theme];
  const fill = (color, d) => { g.fillStyle = color; g.fill(new Path2D(d)); };
  const line = (color, width, d) => { g.strokeStyle = color; g.lineWidth = width; g.stroke(new Path2D(d)); };
  const both = (color, d, width = 2.2) => { fill(color, d); line(C.ink, width, d); };

  // Far arm, folded under the head: the elbow shows beyond it.
  both(C.top, 'M96 -22 C118 -12 142 -13 166 -17 C178 -19 186 -10 178 -3 C168 3 130 2 100 0 Z');
  // Far leg, crossed over the near knee: thigh behind, shin out to the left.
  both(C.trousers, 'M4 -30 C-22 -58 -42 -80 -56 -97 C-64 -106 -78 -101 -78 -92 C-66 -70 -44 -40 -22 -14 Z');
  both(C.trousers, 'M-52 -99 C-60 -108 -74 -104 -84 -96 C-100 -84 -114 -74 -126 -67 C-130 -60 -124 -53 -117 -54 C-100 -62 -76 -72 -60 -80 C-50 -86 -46 -92 -52 -99 Z');
  // Its sock and shoe.
  both(C.sock, 'M-126 -68 C-131 -66 -134 -63 -135 -60 L-128 -50 C-124 -51 -120 -52 -116 -54 Z', 1.8);
  both(C.shoe, 'M-133 -62 C-140 -74 -146 -84 -153 -92 C-160 -98 -169 -92 -167 -84 C-162 -70 -150 -54 -138 -46 C-131 -43 -125 -47 -127 -52 C-129 -56 -131 -59 -133 -62 Z');

  line(C.ink, 1.6, 'M-162 -88 C-156 -72 -146 -58 -133 -49');
  line(C.phones, 2, 'M-158 -90 C-152 -76 -143 -63 -131 -53');

  // Near leg, knee up, foot flat on the page.
  both(C.trousers, 'M10 -34 C-14 -52 -36 -72 -52 -86 C-62 -93 -76 -88 -78 -76 C-82 -52 -88 -30 -94 -11 L-72 -7 C-66 -24 -60 -40 -55 -54 C-40 -38 -22 -14 -6 -1 C8 1 22 0 30 -2 L30 -34 Z');
  both(C.sock, 'M-94 -12 L-72 -8 L-74 -2 L-96 -5 Z', 1.8);
  both(C.shoe, 'M-72 -5 C-70 -1 -72 1 -78 1 L-122 1 C-129 1 -130 -6 -124 -9 C-114 -13 -104 -15 -96 -16 C-90 -11 -80 -8 -72 -5 Z');

  line(C.phones, 2, 'M-124 -3.4 L-76 -3.4');
  line(C.ink, 1.5, 'M-104 -13 L-101 -9.6 M-98 -14.4 L-95 -11');

  // Body.
  both(C.top, 'M22 -39 C46 -44 74 -45 98 -41 C112 -37 116 -24 112 -12 C110 -3 104 0 92 0 L18 0 C10 -10 10 -30 22 -39 Z');

  // The book, face down on the chest.
  both(C.leaf, 'M24 -42 L50 -63 L78 -45 L74 -42 L50 -56 L28 -39 Z', 1.6);
  both(C.cover, 'M18 -43 L49 -68 C50 -69 52 -69 53 -68 L86 -46 L82 -42 L51 -62 L22 -39 Z', 1.8);

  // Near arm: elbow on the page, hand on the book.
  both(C.top, 'M98 -38 C108 -34 110 -24 104 -17 C94 -7 82 0 70 1 C58 2 52 -6 50 -14 C47 -26 42 -38 36 -46 L50 -54 C58 -46 64 -35 67 -26 C76 -31 86 -38 98 -38 Z');
  both(C.skin, 'M36 -46 C30 -50 27 -55 30 -59 C36 -65 46 -64 51 -60 C54 -57 53 -55 50 -53 Z', 1.8);

  // Head, face to the sky. Drawn upright facing left, then turned a quarter.
  g.save();
  g.translate(140, -37);
  g.rotate(Math.PI / 2 - 0.2);
  both(C.skin, 'M12 12 L15 36 L-7 37 L-5 20 Z');
  both(C.top, 'M17 31 C10 35 0 36 -9 33 L-10 42 L18 41 Z', 1.8);
  both(C.skin, 'M-12 -18 C-17 -13 -18.6 -8 -18 -4 C-18 -2 -17 -1 -17.4 0.4 C-19 3 -23 6 -23.4 8.2 C-23.4 10 -21 10.6 -18.8 10.4 C-18.4 11.8 -20.8 13 -20.4 14.6 C-20 15.6 -18.6 15.6 -17.8 15.8 C-19 16.6 -19.6 18 -18.8 19 C-18 19.8 -17.2 20 -17.4 21.2 C-17.8 24 -15.6 26.6 -12.4 26.8 C-7 27 -1 24 3 21 L10 10 L8 -18 Z');
  fill(C.skinLit, 'M-14.6 -13 C-16.6 -9 -16.4 -5 -15.8 -2 C-16 1 -20 5 -21 7.6 C-19.6 9 -17.4 8.4 -16.6 9.4 C-16.4 11.4 -18.4 12.4 -18.2 13.8 C-16.6 14.4 -16.2 15.6 -16.4 16.6 C-17 18 -15.6 19 -15.4 20.6 C-15.4 22.6 -14.4 24.4 -12.6 24.8 C-13.6 21 -12.4 18.6 -13.2 16 C-14 13 -12.6 11.4 -13.6 8.6 C-14.8 5 -12.6 0 -12.6 -5 Z');
  line(C.ink, 1.5, 'M-15 2 C-13 0.4 -10.4 0.4 -8.6 2');
  line(C.ink, 1.3, 'M-14 -4 C-12 -5.6 -9.6 -5.6 -7.6 -4.6');
  line(C.ink, 1.3, 'M-18 15.8 C-15.4 16.4 -13.4 15.8 -12 14.6');
  // Curls.
  g.fillStyle = C.hair;
  for (const [x, y, r] of [[-8, -18, 8], [-4, -25, 9], [5, -29, 9.5], [15, -27, 9.5], [23, -20, 9.5], [27, -10, 9], [26, 0, 9], [22, 9, 8.5], [15, 15, 7], [8, -12, 16], [14, -4, 14], [2, -14, 9]]) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (const d of ['M-9 -22 a5 5 0 0 1 7 -4', 'M-1 -31 a5 5 0 0 1 7 -2', 'M20 -29 a5 5 0 0 1 6 5', 'M29 -16 a5 5 0 0 1 2 7', 'M28 0 a5 5 0 0 1 -2 6', 'M18 -14 a5 5 0 0 1 5 5', 'M-3 -17 a4 4 0 0 1 5 -3']) line(C.curl, 1.3, d);
  // Headphones, the band pressed into the curls.
  line(C.ink, 9, 'M3 4 C3 -10 5 -22 10 -34');
  line(C.phones, 5.4, 'M3 4 C3 -10 5 -22 10 -34');
  g.fillStyle = C.phones; g.strokeStyle = C.ink; g.lineWidth = 2.3;
  g.beginPath(); g.ellipse(3, 6, 10.4, 12.6, 0.06, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = C.phonesDark; g.beginPath(); g.ellipse(4, 6.4, 5.8, 7.8, 0.06, 0, Math.PI * 2); g.fill();
  line(C.leaf, 1.6, 'M-3.6 1 C-3.4 -1.6 -1.6 -3.6 0.6 -4.2');
  g.restore();

  // Cuts that catch the light, on the side of the sun.
  for (const [d, w] of [
    ['M-73 -74 C-77 -54 -82 -36 -87 -19', 2], ['M-68 -70 C-71 -56 -75 -42 -79 -28', 1.4], ['M-64 -62 C-66 -54 -68 -46 -71 -38', 1.1],
    ['M-64 -98 C-76 -95 -92 -82 -112 -69', 1.7], ['M-68 -91 C-80 -84 -92 -77 -104 -70', 1.2],
    ['M-46 -76 C-30 -61 -14 -46 2 -36', 1.3], ['M-40 -64 C-28 -52 -16 -40 -4 -32', 1],
  ]) line(C.lit, w, d);
  for (const [d, w] of [
    ['M58 -10 C54 -20 50 -30 45 -40', 1.7], ['M98 -32 C90 -31 80 -26 72 -20', 1.5], ['M100 -26 C94 -21 86 -15 78 -11', 1.2],
    ['M24 -32 C30 -34 34 -35 38 -35', 1.4], ['M21 -24 C28 -26 34 -26 40 -26', 1.2], ['M20 -16 C28 -18 36 -18 43 -17', 1.1],
    ['M176 -12 C168 -13 156 -11 144 -9', 1.4],
  ]) line(C.topLit, w, d);
};
