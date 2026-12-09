/* Karts Turbo: definiciones de las pistas y de las copas (openspec: karts-pistas-mesoamericanas, karts-pistas-grandes).
   Script clásico sin DOM: lo cargan juegos.html y karts.html ANTES de arcade.js, y las pruebas de Deno.
   Cada pista: trazado (curva Catmull-Rom cerrada por `puntos`, `mitad` = medio ancho del camino), física (`fuera`,
   `lento` = tope fuera del camino, `agarre` 1 = asfalto, menos = resbala), colores del piso, `tema` (cielo de 360°),
   `decor` (adornos al azar: [nombre, ancho, alto, probabilidad acumulada]), `fijos` (adornos por tramo), `desc` y
   `mecanicas` (zonas deterministas sobre el camino). `sala: true` = se usa también en las partidas en sala (las 8
   desde juegos-en-vivo, igual que MAPAS_SALA de server/juegos/carreras.ts).
   karts-pistas-grandes: vueltas ≈ 3 veces más largas (escala ≈ 2.3× más tramos nuevos hacia el interior; radio mínimo ≥
   el de antes), `vueltas` por pista y mecánicas escaladas. Los récords se guardan con VERSION_PISTAS (progreso
   `pistasV`); el servidor importa este archivo para validar los tiempos de las salas (server/juegos/carreras.ts).
   karts-3-vueltas: 3 vueltas por carrera en las 16 pistas (antes 2); la referencia, los límites de sala y los bots se
   recalculan solos en arcade.js a partir de `vueltas`. */
(function (raiz) {
  'use strict';

  const PISTAS = [
    { id: 'pradera', nombre: 'Circuito Pradera', emoji: '🌳', sala: true, desc: 'Lomas verdes, flores y globos: la pista para empezar.',
      mitad: 58, fuera: 'pasto', lento: 0.55, agarre: 1,
      color: { fondo: '#4caf50', fondo2: '#43a047', camino: '#5b5f66', borde1: '#e53935', borde2: '#ffffff', linea: '#f5f5f5' },
      tema: { cielo: ['#2f7fe0', '#86c5f5', '#dff1fd'], bruma: '#d6ecfb', lejos: '#7fa9c9', cerca: '#3f9a4a', cerca2: '#2c7a36', franja: '#3fa046', sol: '#fffbe0', nubes: 1 },
      decor: [['arbol', 46, 62, 0.55], ['arbusto', 26, 17, 0.85], ['globo', 20, 52, 1]],
      vueltas: 3, puntos: [[1070, 382], [1638, 321], [2795, 370], [3541, 743], [3611, 1536], [3075, 1932], [2632, 1581], [2314, 1127], [1784, 936], [1318, 1254], [1529, 1648], [1784, 2049], [1254, 2452], [733, 2355], [298, 1986], [312, 1239], [796, 1182], [957, 872], [588, 588], [664, 336]] },
    { id: 'desierto', nombre: 'Cañón del Desierto', emoji: '🌵', sala: true, desc: 'Arena que frena, cactus y mesetas al atardecer.',
      mitad: 54, fuera: 'arena', lento: 0.45, agarre: 0.95,
      color: { fondo: '#e9c27a', fondo2: '#ddb067', camino: '#8a6a4a', borde1: '#b5462e', borde2: '#f3e3c3', linea: '#f3e3c3' },
      tema: { cielo: ['#e8662a', '#f7ae6b', '#ffe9c7'], bruma: '#f8dcb4', lejos: '#c88b5c', cerca: '#a5532e', cerca2: '#7e3c1f', franja: '#d8aa62', sol: '#fff6c2', nubes: 0 },
      decor: [['cactus', 22, 46, 0.5], ['rocaDesierto', 40, 24, 0.85], ['mesa', 70, 44, 1]],
      vueltas: 3, puntos: [[1046, 393], [1527, 321], [2515, 463], [3402, 317], [3821, 930], [3635, 1653], [3056, 1519], [2632, 1042], [2093, 855], [1784, 1360], [2208, 1731], [2236, 2306], [1387, 2594], [645, 2566], [330, 2004], [807, 1699], [902, 1298], [376, 1063], [503, 534]] },
    { id: 'hielo', nombre: 'Lago Helado', emoji: '❄️', sala: true, desc: 'El hielo resbala: frena antes de cada curva.',
      mitad: 60, fuera: 'nieve', lento: 0.5, agarre: 0.55,
      color: { fondo: '#eef6fb', fondo2: '#e1eef7', camino: '#9cc9e8', borde1: '#3d7dbf', borde2: '#ffffff', linea: '#ffffff' },
      tema: { cielo: ['#3f9fdc', '#a6daf6', '#effaff'], bruma: '#e6f4fc', lejos: '#9dbcd8', cerca: '#f4f9fd', cerca2: '#a9c9e2', franja: '#dce9f3', sol: '#ffffff', nubes: 1 },
      decor: [['pino', 38, 66, 0.6], ['muneco', 18, 30, 0.75], ['bloque', 26, 22, 1]],
      vueltas: 3, puntos: [[953, 566], [1383, 324], [2357, 638], [3307, 228], [4075, 899], [3881, 1939], [2938, 2477], [2500, 1840], [2610, 1290], [2060, 1015], [1565, 1400], [1730, 1950], [1292, 2454], [497, 2215], [309, 1585], [652, 1268], [566, 808]] },
    { id: 'volcan', nombre: 'Volcán Rugiente', emoji: '🌋', sala: true, desc: 'Charcos de lava a las orillas: no te salgas.',
      mitad: 54, fuera: 'roca', lento: 0.5, agarre: 0.95, lava: true,
      color: { fondo: '#3b2a2a', fondo2: '#33231f', camino: '#2b2b30', borde1: '#ff6d00', borde2: '#ffd180', linea: '#ffab40' },
      tema: { cielo: ['#12060d', '#4a1416', '#a9381c'], bruma: '#6b2416', lejos: '#3b1c24', cerca: '#1f1218', cerca2: '#120a0e', franja: '#2c1f1e', sol: null, nubes: 0 },
      decor: [['rocaVolcan', 40, 28, 0.5], ['obsidiana', 26, 40, 0.8], ['fumarola', 24, 30, 1]],
      vueltas: 3, puntos: [[989, 407], [1497, 333], [2313, 704], [3178, 416], [3912, 918], [3820, 1770], [3035, 2079], [2652, 1596], [2082, 1326], [1335, 1579], [1695, 2103], [1857, 2453], [1389, 2665], [846, 2747], [228, 2207], [400, 1297], [901, 1217], [1025, 848], [502, 676], [560, 441]] },

    // ---------- Pistas mesoamericanas (carrera rápida, Copa Mesoamericana y, desde juegos-en-vivo, salas) ----------
    { id: 'tenochtitlan', nombre: 'Calzadas de Tenochtitlan', emoji: '🛶', sala: true, civ: 'Mexica', desc: 'Calzadas sobre el lago y chinampas. ¡Cuidado con la trajinera!',
      mitad: 56, fuera: 'agua', lento: 0.42, agarre: 1,
      color: { fondo: '#2b8a96', fondo2: '#23798a', camino: '#c39a5f', borde1: '#a4502a', borde2: '#f1e3c4', linea: '#f6ead0' },
      tema: { cielo: ['#3a86c8', '#9fd0ea', '#eaf6f4'], bruma: '#d5ebe7', lejos: '#7d97b0', cerca: '#4f8f6a', cerca2: '#2f6b4c', franja: '#25818f', sol: '#fff7d6', nubes: 1 },
      decor: [['ahuejote', 18, 72, 0.5], ['maiz', 24, 26, 0.85], ['canoa', 46, 18, 1]],
      fijos: [],
      // karts-pistas-grandes: 3 canales con trajinera (periodos distintos para que no crucen a la vez)
      mecanicas: [{ tipo: 'trajinera', cerca: [2740, 1500], periodo: 5.2 }, { tipo: 'trajinera', cerca: [1570, 1883], periodo: 4.6 }, { tipo: 'trajinera', cerca: [1082, 2557], periodo: 5.8 }],
      vueltas: 3, puntos: [[826, 323], [1936, 300], [3023, 323], [3648, 689], [3512, 1351], [2885, 1467], [2291, 1558], [1964, 1132], [1340, 1028], [998, 1474], [1370, 1800], [2036, 2100], [1655, 2555], [745, 2468], [387, 1966], [695, 1527], [279, 1105], [440, 543]] },
    { id: 'teotihuacan', nombre: 'Calzada de los Muertos', emoji: '🔺', sala: true, civ: 'Teotihuacana', desc: 'Entre las pirámides del Sol y de la Luna. Pisa las rampas de velocidad.',
      mitad: 58, fuera: 'tierra', lento: 0.5, agarre: 1,
      color: { fondo: '#b98b5e', fondo2: '#a87a50', camino: '#8f877e', borde1: '#b0302a', borde2: '#ece0c9', linea: '#ece0c9' },
      tema: { cielo: ['#2d6fb8', '#8ec1e6', '#f2e8d5'], bruma: '#efe2cc', lejos: '#8a8f9a', cerca: '#9a7a58', cerca2: '#7a5c40', franja: '#ad8155', sol: '#fff3c4', nubes: 1 },
      decor: [['maguey', 28, 24, 0.5], ['nopal', 22, 30, 0.8], ['plataforma', 84, 34, 1]],
      fijos: [{ img: 'serpiente', w: 26, h: 22, desde: [1240, 305], hasta: [3378, 303], cada: 18, lado: 1.0 }],
      // karts-pistas-grandes: 4 rampas en la Calzada de los Muertos, 3 en la recta baja y 2 en la del costado
      mecanicas: [{ tipo: 'turbo', cerca: [1983, 306], lado: -0.35, r: 22 }, { tipo: 'turbo', cerca: [2363, 301], lado: 0.35, r: 22 }, { tipo: 'turbo', cerca: [2743, 297], lado: -0.35, r: 22 }, { tipo: 'turbo', cerca: [3123, 284], lado: 0.35, r: 22 },
        { tipo: 'turbo', cerca: [1764, 2105], lado: 0.35, r: 22 }, { tipo: 'turbo', cerca: [1719, 1853], lado: -0.35, r: 22 }, { tipo: 'turbo', cerca: [1664, 1604], lado: 0.35, r: 22 },
        { tipo: 'turbo', cerca: [305, 1475], lado: -0.35, r: 22 }, { tipo: 'turbo', cerca: [294, 1095], lado: 0.35, r: 22 }],
      vueltas: 3, puntos: [[1100, 314], [1798, 309], [2642, 300], [3454, 324], [3831, 747], [3579, 1260], [2748, 1265], [2188, 1476], [2405, 2224], [1852, 2472], [1733, 1905], [1477, 1156], [849, 1212], [1130, 1926], [869, 2407], [394, 1877], [300, 1030], [551, 475]] },
    { id: 'chichen', nombre: 'Sacbé de Chichén Itzá', emoji: '🐍', sala: true, civ: 'Maya', desc: 'Camino blanco en la selva, salto sobre el cenote y juego de pelota.',
      mitad: 56, fuera: 'selva', lento: 0.5, agarre: 1,
      color: { fondo: '#2f6b2f', fondo2: '#285e28', camino: '#ddd2b6', borde1: '#2f6b5f', borde2: '#f4ecd8', linea: '#b6a77f' },
      tema: { cielo: ['#2a7fc0', '#86c7e8', '#e8f4ea'], bruma: '#d6ead6', lejos: '#5f8f6a', cerca: '#2f6f3a', cerca2: '#1f5129', franja: '#347a34', sol: '#fffbe0', nubes: 1 },
      decor: [['ceiba', 56, 76, 0.45], ['palma', 30, 56, 0.85], ['estela', 18, 36, 1]],
      fijos: [{ img: 'muroPelota', medio: 'muroAro', w: 40, h: 34, desde: [2163, 2431], hasta: [1250, 2421], cada: 5, lado: 1.15 }],
      // karts-pistas-grandes: dos rampas con su cenote (la recta del costado y la recta baja, antes del juego de pelota)
      mecanicas: [{ tipo: 'salto', cerca: [3609, 1067], lado: 0, r: 30 }, { tipo: 'cenote', cerca: [3606, 1163], lado: 0, r: 42 },
        { tipo: 'salto', cerca: [2651, 2434], lado: 0, r: 30 }, { tipo: 'cenote', cerca: [2555, 2433], lado: 0, r: 42 }],
      vueltas: 3, puntos: [[905, 339], [1583, 324], [2197, 352], [2293, 905], [2081, 1446], [2610, 1730], [2995, 1235], [3028, 652], [3358, 388], [3600, 652], [3591, 1316], [3519, 1921], [3035, 2381], [2188, 2430], [1341, 2430], [663, 2309], [300, 1849], [518, 1316], [324, 832], [469, 421]] },
    { id: 'laventa', nombre: 'Selva de La Venta', emoji: '🗿', sala: true, civ: 'Olmeca', desc: 'Cabezas colosales, un río y lodo que te frena en la selva.',
      mitad: 58, fuera: 'selva', lento: 0.5, agarre: 0.95,
      color: { fondo: '#245a2c', fondo2: '#1e4d25', camino: '#6e5a44', borde1: '#2f3437', borde2: '#a4ab9f', linea: '#c9b48a' },
      tema: { cielo: ['#4f7f8f', '#a9c9c4', '#e3eee6'], bruma: '#cfe0d6', lejos: '#4c6b58', cerca: '#1f4d2a', cerca2: '#143a1e', franja: '#2a6431', sol: '#f5f5dc', nubes: 1 },
      decor: [['helecho', 28, 22, 0.45], ['cacao', 36, 48, 0.85], ['altar', 48, 30, 1]],
      fijos: [{ img: 'cabezaColosal', w: 48, h: 54, desde: [1100, 300], hasta: [3804, 539], cada: 34, lado: 1.9 }, { img: 'cabezaColosal', w: 48, h: 54, desde: [2790, 2577], hasta: [1157, 1462], cada: 34, lado: 1.9 }],
      // karts-pistas-grandes: 7 zonas de lodo repartidas en la vuelta
      mecanicas: [{ tipo: 'lodo', cerca: [2211, 564], lado: 0.35, r: 40 }, { tipo: 'lodo', cerca: [3804, 539], lado: -0.3, r: 42 }, { tipo: 'lodo', cerca: [3788, 1473], lado: 0.3, r: 40 },
        { tipo: 'lodo', cerca: [3043, 2542], lado: -0.3, r: 42 }, { tipo: 'lodo', cerca: [2047, 1669], lado: 0.3, r: 40 }, { tipo: 'lodo', cerca: [1186, 1724], lado: -0.3, r: 42 },
        { tipo: 'lodo', cerca: [333, 1739], lado: 0.3, r: 40 }],
      rio: [[100, 1650], [800, 1500], [1500, 1650], [2300, 1350], [3100, 1150], [4100, 1250]],
      vueltas: 3, puntos: [[1026, 320], [1728, 232], [2454, 662], [3180, 228], [3905, 657], [3912, 1346], [3446, 1704], [3543, 2236], [2865, 2575], [1970, 2346], [2060, 1730], [1730, 1070], [1180, 1180], [1180, 1840], [960, 2423], [518, 2284], [300, 1510], [373, 784], [639, 397]] },

    // ---------- karts-copa-reinos: Copa Reinos Antiguos (difícil), con tramos DENTRO de cada monumento ----------
    // `interiores`: tramos entre las muestras más cercanas a `desde` y `hasta`; `ancho` = medio ancho entre muros en veces
    // `mitad`; `muro` 0 = dos muros, 1 / -1 = solo el muro de ese lado (cámara abierta). `int` = colores del interior
    // (piso, juntas, muro, cielo de la bóveda y acento). `columnas` = columnas fijas en el camino (slalom), alternadas.
    // `adornos` = adornos sueltos en un punto. `bots` = multiplica la habilidad de los bots del modo individual.
    { id: 'giza', nombre: 'Gran Pirámide de Giza', emoji: '🔺', sala: true, trazado: 3, civ: 'Egipcia', desc: 'Arena del desierto y, adentro, la Gran Galería con bloques que caen.',
      mitad: 50, fuera: 'arena', lento: 0.45, agarre: 0.95, ritmoBots: 1.03,
      color: { fondo: '#e2c48a', fondo2: '#d4b277', camino: '#b39466', borde1: '#8a5a2b', borde2: '#f1e2c0', linea: '#f6ecd2' },
      tema: { cielo: ['#3b7fc4', '#9cc8e8', '#f4e4c4'], bruma: '#f0dcb8', lejos: '#c9a877', cerca: '#b88f5a', cerca2: '#9a7445', franja: '#d8b97f', sol: '#fff3c8', nubes: 0 },
      int: { piso: '#3b2d20', junta: '#20170e', muro: '#9a774c', cielo: ['#0c0805', '#24180f', '#3d2a18'], acento: '#c9a24f' },
      decor: [['palmaDatil', 30, 58, 0.45], ['rocaDesierto', 40, 24, 0.85], ['piramideChica', 96, 62, 1]],
      // karts-curvas-complejas: interiores, mecánicas y adornos colocados sobre el trazado nuevo.
      adornos: [{ img: 'esfingeGrande', x: 3078, y: 298, w: 120, h: 66 }],
      interiores: [{ nombre: 'Cámara del rey', desde: [1020, 734], hasta: [2028, 397], ancho: 0.95, muro: 0 }, { nombre: 'Gran Galería', desde: [2028, 397], hasta: [2949, 1834], ancho: 0.82, muro: 0 }],
      mecanicas: [{ tipo: 'arena', cerca: [180, 1647], lado: 0.4, r: 40 }, { tipo: 'arena', cerca: [1242, 1577], lado: -0.4, r: 40 },
        { tipo: 'arena', cerca: [1520, 1831], lado: 0.35, r: 40 }, { tipo: 'arena', cerca: [1552, 983], lado: -0.35, r: 40 },
        { tipo: 'bloques', cerca: [726, 481], lado: -0.3, r: 24, periodo: 3.8, desfase: 0 }, { tipo: 'bloques', cerca: [1563, 201], lado: 0.4, r: 24, periodo: 4.2, desfase: 1.3 },
        { tipo: 'bloques', cerca: [2056, 791], lado: -0.4, r: 24, periodo: 3.6, desfase: 2.1 }, { tipo: 'bloques', cerca: [2579, 1337], lado: 0, r: 24, periodo: 4.4, desfase: 0.7 },
        { tipo: 'arena', cerca: [2695, 2357], lado: 0.35, r: 40 }],
      vueltas: 3, puntos: [[1356,2357], [1206,2357], [1056,2357], [906,2357], [755,2350], [610,2312], [476,2243], [361,2147], [270,2027], [208,1890], [180,1742], [187,1592], [229,1447], [304,1317], [408,1209], [536,1130], [679,1086], [829,1079], [976,1111], [1110,1182], [1220,1286], [1290,1418], [1256,1561], [1129,1637], [986,1599], [886,1486], [743,1451], [618,1530], [587,1674], [658,1806], [769,1908], [903,1978], [1050,2009], [1201,2001], [1343,1956], [1470,1876], [1574,1768], [1648,1637], [1690,1492], [1695,1342], [1666,1194], [1604,1058], [1512,938], [1396,843], [1262,775], [1117,738], [965,731], [818,704], [727,587], [741,440], [853,342], [1003,331], [1153,331], [1300,299], [1428,219], [1577,200], [1728,205], [1872,248], [1991,338], [2055,474], [2056,624], [2056,776], [2056,927], [2056,1079], [2091,1223], [2226,1277], [2376,1277], [2527,1290], [2615,1405], [2616,1557], [2618,1709], [2706,1824], [2856,1837], [3006,1837], [3142,1891], [3176,2035], [3171,2187], [3090,2312], [2948,2357], [2798,2357], [2648,2357], [2498,2357], [2348,2357], [2198,2357], [2048,2357], [1898,2357], [1748,2357], [1598,2357], [1448,2357]] },
    { id: 'castillo', nombre: 'Interior de El Castillo', emoji: '🐍', sala: true, trazado: 3, civ: 'Maya', desc: 'La serpiente de luz, escaleras ocultas y el trono del jaguar rojo.',
      mitad: 50, fuera: 'pasto', lento: 0.5, agarre: 1, ritmoBots: 1.03,
      color: { fondo: '#3f7a3a', fondo2: '#356b31', camino: '#cfc4a6', borde1: '#8e2f22', borde2: '#efe6cf', linea: '#b8a986' },
      tema: { cielo: ['#e9803a', '#f6bf78', '#fbe7c2'], bruma: '#f6dcb4', lejos: '#6f8f6a', cerca: '#3c6f3a', cerca2: '#2b5429', franja: '#3a7536', sol: '#fff1c0', nubes: 1 },
      int: { piso: '#36362f', junta: '#1c1c18', muro: '#a39b82', cielo: ['#07090a', '#1a1d1a', '#2e3129'], acento: '#9e2b1f' },
      decor: [['palma', 30, 56, 0.45], ['columnaMaya', 18, 48, 0.8], ['chacmool', 34, 22, 1]],
      // karts-curvas-complejas: interiores, mecánicas y adornos colocados sobre el trazado nuevo.
      fijos: [{ img: 'kukulkan', w: 30, h: 24, desde: [3945, 197], hasta: [3457, 197], cada: 30, lado: 1.3 }],
      adornos: [{ img: 'tronoJaguar', x: 4071, y: 2044, w: 64, h: 50 }],
      interiores: [{ nombre: 'Templo del jaguar', desde: [3433, 197], hasta: [2650, 970], ancho: 1, muro: 0 }, { nombre: 'Sala de las serpientes', desde: [2650, 970], hasta: [2007, 783], ancho: 1, muro: 0 }, { nombre: 'Cámara del trono', desde: [2007, 783], hasta: [1370, 257], ancho: 1, muro: 0 }, { nombre: 'Salida del templo', desde: [1370, 257], hasta: [800, 1030], ancho: 1, muro: 0 }, { nombre: 'Escaleras interiores', desde: [2693, 2112], hasta: [3437, 1515], ancho: 0.8, muro: 0 }, { nombre: 'Escalera de la cima', desde: [3437, 1515], hasta: [4192, 718], ancho: 0.8, muro: 0 }],
      mecanicas: [{ tipo: 'luz', cerca: [2565, 2110], lado: -0.35, r: 22 }, { tipo: 'luz', cerca: [3769, 200], lado: 0.35, r: 22 },
        { tipo: 'luz', cerca: [804, 631], lado: -0.35, r: 22 }, { tipo: 'losa', cerca: [3213, 1509], r: 20, periodo: 4 },
        { tipo: 'losa', cerca: [3204, 601], r: 20, periodo: 4.6 }, { tipo: 'losa', cerca: [1701, 1022], r: 20, periodo: 5.2 }],
      vueltas: 3, puntos: [[1254,2110], [1404,2110], [1554,2110], [1704,2110], [1854,2110], [2005,2116], [2141,2180], [2290,2182], [2425,2117], [2576,2110], [2726,2110], [2872,2080], [2932,1948], [2932,1796], [2933,1644], [3016,1525], [3166,1510], [3316,1510], [3468,1508], [3581,1416], [3592,1266], [3592,1116], [3622,971], [3754,910], [3904,910], [4056,909], [4176,827], [4192,678], [4192,527], [4192,376], [4142,238], [4000,200], [3848,200], [3696,200], [3544,200], [3392,200], [3251,241], [3204,380], [3204,530], [3204,680], [3204,830], [3165,972], [3026,1020], [2876,1020], [2725,1017], [2614,923], [2604,772], [2604,622], [2593,472], [2478,382], [2326,380], [2176,380], [2040,433], [2004,576], [2004,726], [2004,878], [1927,1001], [1778,1020], [1628,1020], [1480,1000], [1405,876], [1404,724], [1404,574], [1404,424], [1385,276], [1260,200], [1108,200], [956,200], [828,269], [804,416], [804,566], [804,716], [804,866], [803,1018], [727,1143], [580,1170], [430,1170], [281,1185], [180,1293], [190,1440], [305,1533], [456,1540], [606,1540], [747,1583], [804,1718], [804,1868], [816,2018], [931,2108], [1082,2110]] },
    { id: 'karnak', nombre: 'Templo de Karnak', emoji: '🏛️', sala: true, trazado: 3, civ: 'Egipcia', desc: 'Avenida de esfinges y slalom entre las columnas gigantes.',
      mitad: 52, fuera: 'arena', lento: 0.45, agarre: 0.95, ritmoBots: 1.03,
      color: { fondo: '#d9b77a', fondo2: '#cba869', camino: '#c4a878', borde1: '#2f5f8a', borde2: '#efe2c2', linea: '#f3e6c9' },
      tema: { cielo: ['#2f78c0', '#8fc3e6', '#f6e6c6'], bruma: '#f1dfbd', lejos: '#c4a67a', cerca: '#a98656', cerca2: '#8a6a40', franja: '#cfae74', sol: '#fff4cc', nubes: 0 },
      int: { piso: '#3d3022', junta: '#1f170f', muro: '#b39066', cielo: ['#0a0806', '#1f1710', '#35271a'], acento: '#2f5f8a' },
      decor: [['palmaDatil', 30, 58, 0.45], ['obelisco', 16, 80, 0.75], ['estatuaFaraon', 40, 72, 1]],
      // karts-curvas-complejas: interiores, mecánicas y adornos colocados sobre el trazado nuevo.
      fijos: [{ img: 'esfinge', w: 34, h: 26, desde: [179, 2650], hasta: [180, 970], cada: 14, lado: 1.3 }],
      lago: { x: 2500, y: 689, rx: 230, ry: 230 },
      interiores: [{ nombre: 'Santuario', desde: [1855, 883], hasta: [1714, 1533], ancho: 0.84, muro: 0 }, { nombre: 'Capilla de la barca', desde: [1714, 1533], hasta: [2520, 2494], ancho: 0.84, muro: 0 }, { nombre: 'Sala hipóstila', desde: [2422, 2944], hasta: [486, 2945], ancho: 1, muro: 0 }],
      columnas: [{ desde: [2294, 2944], hasta: [614, 2944], cada: 15, lado: 0.45 }],
      mecanicas: [{ tipo: 'losa', cerca: [1641, 869], r: 20, periodo: 4.2 }, { tipo: 'losa', cerca: [1214, 1196], r: 20, periodo: 4.8 }],
      vueltas: 3, puntos: [[700,489], [850,489], [1000,489], [1150,489], [1300,489], [1443,446], [1591,425], [1731,479], [1880,472], [1989,370], [2104,271], [2243,212], [2394,200], [2541,235], [2670,315], [2768,430], [2825,571], [2835,721], [2798,868], [2717,996], [2600,1092], [2459,1148], [2308,1156], [2162,1117], [2035,1035], [1935,921], [1796,869], [1646,869], [1495,880], [1357,936], [1250,1041], [1215,1186], [1219,1337], [1316,1446], [1467,1454], [1619,1458], [1727,1555], [1735,1706], [1739,1857], [1836,1966], [1987,1974], [2139,1978], [2247,2075], [2255,2226], [2259,2377], [2356,2486], [2507,2494], [2659,2498], [2767,2595], [2775,2746], [2719,2882], [2585,2944], [2433,2944], [2281,2944], [2129,2944], [1977,2944], [1825,2944], [1674,2944], [1522,2944], [1370,2944], [1218,2944], [1066,2944], [914,2944], [762,2944], [610,2944], [458,2944], [308,2930], [200,2830], [180,2682], [180,2530], [180,2378], [180,2226], [180,2074], [180,1922], [180,1770], [180,1618], [180,1466], [180,1314], [180,1162], [180,1010], [180,858], [180,707], [232,567], [360,492], [512,489]] },
    { id: 'angkor', nombre: 'Galerías de Angkor Wat', emoji: '🛕', sala: true, trazado: 3, civ: 'Jemer', desc: 'Calzada sobre el foso, galerías con roca rodante y selva.',
      mitad: 50, fuera: 'selva', lento: 0.5, agarre: 1, ritmoBots: 1.03,
      color: { fondo: '#2f6a2f', fondo2: '#275b27', camino: '#8d8a7c', borde1: '#5b6b3a', borde2: '#c9c4b0', linea: '#c9c4b0' },
      tema: { cielo: ['#3a7fb5', '#9fcbe0', '#e9f1e6'], bruma: '#d8e6dc', lejos: '#5f7f6a', cerca: '#2e5f34', cerca2: '#1e4824', franja: '#2f6d33', sol: '#fff8dc', nubes: 1 },
      int: { piso: '#34342e', junta: '#1a1a16', muro: '#7f7b6a', cielo: ['#08090a', '#1b1d1b', '#2f322b'], acento: '#6b7a4a' },
      decor: [['arbolRaices', 50, 70, 0.45], ['helecho', 28, 22, 0.8], ['torreAngkor', 64, 96, 1]],
      foso: true,
      // karts-curvas-complejas: interiores, mecánicas y adornos colocados sobre el trazado nuevo.
      fijos: [{ img: 'naga', w: 26, h: 20, desde: [179, 1760], hasta: [179, 496], cada: 12, lado: 1.25 }, { img: 'pilar', w: 14, h: 46, desde: [2182, 1086], hasta: [1448, 1657], cada: 9, lado: 1, solo: 1 }],
      adornos: [{ img: 'torreAngkor', x: 728, y: 1549, w: 110, h: 170 }, { img: 'torreAngkor', x: 728, y: 749, w: 70, h: 110 }, { img: 'torreAngkor', x: 578, y: 1149, w: 70, h: 110 }, { img: 'torreAngkor', x: 1028, y: 1849, w: 70, h: 110 }, { img: 'torreAngkor', x: 2528, y: 2249, w: 70, h: 110 }],
      interiores: [{ nombre: 'Galerías concéntricas', desde: [2368, 306], hasta: [2296, 1425], ancho: 0.9, muro: 0 }, { nombre: 'Patio del templo', desde: [2296, 1425], hasta: [1959, 1015], ancho: 0.9, muro: 0 }, { nombre: 'Galería de los bajorrelieves', desde: [2056, 1094], hasta: [1671, 1780], ancho: 0.9, muro: -1, techo: false }],
      mecanicas: [{ tipo: 'bloques', cerca: [2675, 830], lado: 0.3, r: 24, periodo: 3.8, desfase: 0.4 }, { tipo: 'roca', cerca: [2501, 1289], r: 20, periodo: 3.4, amplitud: 0.5 },
        { tipo: 'roca', cerca: [1560, 602], r: 20, periodo: 3.9, amplitud: 0.5 }, { tipo: 'bloques', cerca: [1213, 1097], lado: -0.3, r: 24, periodo: 4.1, desfase: 1.6 },
        { tipo: 'lodo', cerca: [1673, 2256], lado: 0.3, r: 40 }, { tipo: 'lodo', cerca: [180, 1504], lado: -0.3, r: 40 }],
      vueltas: 3, puntos: [[1500,200], [1650,200], [1800,200], [1950,200], [2101,207], [2246,245], [2380,314], [2495,410], [2586,530], [2647,668], [2674,816], [2666,966], [2622,1110], [2545,1239], [2438,1344], [2308,1420], [2163,1460], [2012,1460], [1867,1421], [1738,1342], [1636,1232], [1589,1092], [1654,959], [1794,913], [1925,981], [2031,1086], [2178,1088], [2283,984], [2282,837], [2195,714], [2076,622], [1936,566], [1786,549], [1638,573], [1500,634], [1383,728], [1293,848], [1234,986], [1211,1135], [1224,1285], [1271,1428], [1350,1556], [1455,1663], [1582,1744], [1723,1795], [1872,1814], [2024,1818], [2148,1897], [2184,2041], [2112,2170], [1970,2214], [1820,2214], [1678,2253], [1576,2362], [1430,2373], [1323,2270], [1188,2214], [1060,2284], [947,2378], [803,2352], [702,2242], [557,2213], [410,2182], [280,2105], [193,1984], [180,1835], [180,1683], [180,1531], [180,1379], [180,1227], [180,1075], [180,923], [180,772], [180,620], [180,468], [204,320], [313,218], [462,200], [612,200], [762,200], [912,200], [1062,200], [1212,200], [1362,200]] },
    // ---------- karts-copa-espacio: pistas espaciales (Copa del Espacio, carrera rápida y salas) ----------
    // `espacio: true` = fuera del camino hay vacío: con barandal (postes de neón) se raspa; en los tramos `abierto` se
    // cae y el dron de rescate te regresa. `ritmoBots` multiplica la habilidad de los bots (y divide el tiempo de los
    // fantasmas de sala). Mecánicas por fracción de la vuelta: `f` (punto) o `tramo: [f0, f1]`.
    { id: 'orbital', nombre: 'Estación Orbital Quetzal', emoji: '🛰️', sala: true, trazado: 3, espacio: true, ritmoBots: 1.04, desc: 'Pasillos y hangares. Las compuertas abren y cierran: pasa por el centro.',
      mitad: 54, fuera: 'vacio', lento: 0.5, agarre: 1,
      color: { fondo: '#03050c', fondo2: '#0b1a3a', camino: '#3b4763', borde1: '#22d3ee', borde2: '#fbbf24', linea: '#a5f3fc' },
      tema: { cielo: ['#01030a', '#081634', '#1a3566'], bruma: '#13284f', lejos: '#1d3a6b', cerca: '#0e1d3a', cerca2: '#091327', franja: '#0b1a3a', sol: null, nubes: 0, espacio: 'orbital' },
      decor: [['espPanel', 50, 28, 0.45], ['espAntena', 18, 56, 0.8], ['espModulo', 96, 60, 1]],
      // karts-curvas-complejas: escalón de pasillos (0.11–0.27), greca del laberinto (0.39–0.74) y horquilla (0.86–0.90).
      mecanicas: [{ tipo: 'compuerta', f: 0.147, periodo: 3.2 }, { tipo: 'compuerta', f: 0.242, periodo: 3.6 }, { tipo: 'abierto', tramo: [0.29, 0.345] },
        { tipo: 'turbo', f: 0.358, lado: -0.35, r: 22 }, { tipo: 'turbo', f: 0.372, lado: 0.35, r: 22 }, { tipo: 'antiturbo', f: 0.43, lado: 0.4, r: 26 },
        { tipo: 'gravedad', tramo: [0.51, 0.61] }, { tipo: 'antiturbo', f: 0.649, lado: -0.4, r: 26 }, { tipo: 'compuerta', f: 0.696, periodo: 4 },
        { tipo: 'turbo', f: 0.79, lado: 0, r: 22 }, { tipo: 'abierto', tramo: [0.85, 0.91] }],
      vueltas: 3, puntos: [[1242,272], [1392,272], [1542,272], [1692,272], [1842,272], [1993,266], [2129,202], [2278,200], [2413,265], [2564,272], [2714,272], [2859,301], [2920,434], [2920,586], [2920,736], [2927,887], [3032,987], [3184,992], [3334,992], [3486,996], [3592,1095], [3600,1246], [3600,1396], [3600,1546], [3657,1680], [3802,1712], [3952,1712], [4103,1721], [4197,1832], [4200,1982], [4153,2121], [4012,2162], [3860,2162], [3708,2162], [3556,2162], [3404,2162], [3258,2136], [3192,2006], [3192,1856], [3192,1706], [3192,1556], [3185,1405], [3078,1306], [2926,1302], [2776,1302], [2636,1346], [2592,1486], [2592,1636], [2592,1786], [2557,1929], [2420,1982], [2270,1982], [2118,1980], [2004,1890], [1992,1740], [1992,1590], [1992,1438], [1910,1318], [1760,1302], [1610,1302], [1463,1325], [1392,1452], [1392,1602], [1392,1752], [1392,1902], [1387,2053], [1284,2156], [1132,2162], [980,2162], [839,2121], [792,1982], [792,1832], [792,1682], [792,1532], [792,1382], [744,1243], [606,1192], [456,1192], [305,1188], [188,1098], [180,951], [287,851], [438,842], [588,842], [731,803], [792,670], [792,520], [802,369], [913,275], [1064,272]] },
    { id: 'anillos', nombre: 'Anillos de Saturno', emoji: '🪐', sala: true, trazado: 3, espacio: true, ritmoBots: 1.05, desc: 'Hielo de los anillos que resbala y rocas que cruzan el camino.',
      mitad: 54, fuera: 'vacio', lento: 0.5, agarre: 0.7,
      color: { fondo: '#04060e', fondo2: '#1c2440', camino: '#5b7594', borde1: '#7dd3fc', borde2: '#fbbf24', linea: '#e0f2fe' },
      tema: { cielo: ['#02030a', '#141a33', '#3a2f3f'], bruma: '#2a2438', lejos: '#3a3350', cerca: '#1a1830', cerca2: '#100f22', franja: '#1c2440', sol: '#fff7e0', nubes: 0, espacio: 'anillos' },
      decor: [['espHielo', 30, 26, 0.5], ['espRoca', 34, 26, 0.85], ['espLunita', 80, 80, 1]],
      // karts-curvas-complejas: espiral doble de los anillos (0.04–0.57), horquilla (0.58–0.63), curva que se cierra (0.70–0.74),
      // chicana (0.75–0.80) y serpentina con 2 horquillas (0.80–0.96).
      mecanicas: [{ tipo: 'turbo', f: 0.07, lado: -0.3, r: 22 }, { tipo: 'asteroide', f: 0.09, periodo: 4.4, ancho: 120 }, { tipo: 'abierto', tramo: [0.1, 0.2] },
        { tipo: 'turbo', f: 0.385, lado: 0, r: 22 }, { tipo: 'abierto', tramo: [0.4, 0.5] }, { tipo: 'asteroide', f: 0.52, periodo: 5, ancho: 120 },
        { tipo: 'brecha', f: 0.635 }, { tipo: 'asteroide', f: 0.745, periodo: 4.7, ancho: 120 }, { tipo: 'abierto', tramo: [0.84, 0.88] }],
      vueltas: 3, puntos: [[1443,200], [1293,200], [1143,200], [993,200], [842,206], [696,240], [558,300], [435,387], [332,496], [252,624], [201,765], [180,915], [192,1065], [236,1209], [311,1340], [414,1450], [540,1534], [682,1585], [832,1600], [982,1576], [1120,1515], [1237,1420], [1324,1296], [1372,1153], [1370,1005], [1274,893], [1126,884], [1017,984], [987,1132], [884,1238], [737,1239], [633,1134], [626,985], [670,842], [754,716], [869,618], [1006,554], [1155,528], [1306,540], [1449,588], [1576,669], [1681,778], [1759,907], [1805,1050], [1820,1200], [1801,1350], [1752,1492], [1675,1622], [1573,1732], [1451,1821], [1315,1884], [1169,1919], [1018,1927], [869,1947], [769,2056], [771,2204], [875,2310], [1024,2327], [1174,2327], [1325,2335], [1458,2405], [1596,2464], [1747,2467], [1898,2465], [2044,2431], [2172,2351], [2254,2226], [2263,2076], [2263,1924], [2233,1778], [2170,1643], [2214,1502], [2263,1362], [2268,1211], [2360,1097], [2509,1080], [2659,1080], [2799,1034], [2853,898], [2780,771], [2635,740], [2485,740], [2339,712], [2264,586], [2263,434], [2221,291], [2098,207], [1947,200], [1797,200], [1647,200]] },
    { id: 'cinturon', nombre: 'Cinturón de Asteroides', emoji: '☄️', sala: true, trazado: 3, espacio: true, ritmoBots: 1.06, desc: 'Asteroides en órbita, huecos con rampa y plataformas que se mueven.',
      mitad: 54, fuera: 'vacio', lento: 0.5, agarre: 0.95,
      color: { fondo: '#05040a', fondo2: '#2a1a14', camino: '#4c4a5a', borde1: '#fb923c', borde2: '#fde047', linea: '#fed7aa' },
      tema: { cielo: ['#020106', '#160c18', '#3b1d1a'], bruma: '#2b1716', lejos: '#3a2420', cerca: '#1c1214', cerca2: '#120b0d', franja: '#2a1a14', sol: '#fff1c2', nubes: 0, espacio: 'cinturon' },
      decor: [['espRoca', 36, 28, 0.55], ['espRocaGrande', 74, 56, 0.85], ['espSatelite', 46, 36, 1]],
      // karts-curvas-complejas: sacacorchos de 277° alrededor del asteroide (0.08–0.25), curva que se cierra (0.29–0.33),
      // laberinto en escalera (0.34–0.50), recta de los huecos (0.56–0.66), chicana (0.66–0.71) y horquilla (0.86–0.91).
      mecanicas: [{ tipo: 'abierto', tramo: [0.12, 0.24] }, { tipo: 'asteroide', f: 0.18, periodo: 4.8, ancho: 120 }, { tipo: 'antiturbo', f: 0.287, lado: 0.4, r: 26 },
        { tipo: 'asteroide', f: 0.45, periodo: 5.4, ancho: 120 }, { tipo: 'turbo', f: 0.572, lado: 0, r: 22 }, { tipo: 'abierto', tramo: [0.585, 0.655] },
        { tipo: 'brecha', f: 0.6 }, { tipo: 'plataforma', f: 0.635, periodo: 5.5, amp: 0.65, ancho: 0.5 }, { tipo: 'antiturbo', f: 0.685, lado: -0.4, r: 26 },
        { tipo: 'turbo', f: 0.752, lado: 0, r: 22 }, { tipo: 'abierto', tramo: [0.765, 0.805] }, { tipo: 'brecha', f: 0.775 }],
      vueltas: 3, puntos: [[1292,446], [1442,446], [1592,446], [1742,446], [1892,446], [2043,441], [2184,386], [2333,396], [2474,445], [2611,393], [2714,283], [2850,216], [3000,200], [3146,239], [3269,327], [3353,452], [3387,600], [3366,749], [3294,882], [3180,981], [3038,1033], [2886,1031], [2746,976], [2634,874], [2512,793], [2360,791], [2210,791], [2061,809], [1926,874], [1829,988], [1807,1135], [1819,1285], [1933,1375], [2085,1377], [2236,1388], [2325,1503], [2327,1655], [2339,1805], [2453,1895], [2605,1897], [2756,1908], [2845,2023], [2847,2175], [2859,2325], [2973,2415], [3125,2417], [3276,2428], [3365,2543], [3365,2694], [3292,2823], [3151,2867], [2999,2867], [2847,2867], [2695,2867], [2543,2867], [2392,2867], [2240,2867], [2088,2867], [1936,2867], [1784,2867], [1633,2876], [1498,2941], [1349,2933], [1213,2870], [1062,2867], [911,2857], [797,2764], [772,2617], [772,2465], [772,2313], [772,2161], [772,2009], [772,1858], [772,1706], [772,1554], [704,1425], [558,1396], [408,1396], [262,1367], [180,1244], [214,1100], [342,1027], [494,1026], [646,1022], [759,930], [772,780], [775,628], [849,499], [988,446], [1140,446]] },
    { id: 'nebulosa', nombre: 'Nebulosa Esmeralda', emoji: '🌌', sala: true, trazado: 3, espacio: true, ritmoBots: 1.08, desc: 'Portales, gravedad baja y plataformas: la pista más difícil.',
      mitad: 54, fuera: 'vacio', lento: 0.5, agarre: 0.9,
      color: { fondo: '#03070a', fondo2: '#0c2a24', camino: '#334658', borde1: '#34d399', borde2: '#f472b6', linea: '#bbf7d0' },
      tema: { cielo: ['#020509', '#0b2230', '#174a3c'], bruma: '#123a33', lejos: '#1b4a40', cerca: '#0c241f', cerca2: '#071713', franja: '#0c2a24', sol: null, nubes: 0, espacio: 'nebulosa' },
      decor: [['espCristal', 22, 40, 0.5], ['espRoca', 30, 24, 0.8], ['espMedusa', 40, 56, 1]],
      // karts-curvas-complejas: remolino en espiral doble (0.04–0.49) con portal que corta al centro, horquilla (0.51–0.56),
      // serpiente de S abierta (0.56–0.67), curva que se cierra (0.68–0.72), recta de los huecos (0.72–0.77) y horquilla doble.
      mecanicas: [{ tipo: 'abierto', tramo: [0.07, 0.13] }, { tipo: 'gravedad', tramo: [0.1, 0.19] }, { tipo: 'portal', f: 0.2, salida: 0.29, lado: -0.55, r: 24 },
        { tipo: 'abierto', tramo: [0.31, 0.36] }, { tipo: 'gravedad', tramo: [0.37, 0.45] }, { tipo: 'antiturbo', f: 0.48, lado: 0.4, r: 26 },
        { tipo: 'abierto', tramo: [0.565, 0.66] }, { tipo: 'antiturbo', f: 0.6, lado: -0.4, r: 26 }, { tipo: 'turbo', f: 0.725, lado: 0, r: 22 },
        { tipo: 'abierto', tramo: [0.73, 0.775] }, { tipo: 'brecha', f: 0.735 }, { tipo: 'plataforma', f: 0.756, periodo: 5, amp: 0.65, ancho: 0.5 },
        { tipo: 'abierto', tramo: [0.8, 0.86] }, { tipo: 'portal', f: 0.79, salida: 0.86, lado: 0.55, r: 24 }],
      vueltas: 3, puntos: [[2075,200], [2225,200], [2375,200], [2525,200], [2677,207], [2824,242], [2961,307], [3081,399], [3180,514], [3251,648], [3291,792], [3298,942], [3271,1089], [3211,1227], [3119,1346], [3001,1439], [2864,1501], [2715,1525], [2565,1509], [2424,1452], [2306,1359], [2221,1235], [2228,1087], [2338,989], [2485,999], [2589,1107], [2723,1169], [2861,1115], [2919,979], [2865,841], [2760,733], [2628,659], [2481,625], [2330,631], [2186,676], [2059,756], [1955,865], [1880,995], [1838,1139], [1830,1289], [1855,1436], [1913,1576], [2000,1700], [2112,1803], [2241,1879], [2385,1928], [2535,1947], [2687,1950], [2813,2027], [2852,2170], [2782,2300], [2641,2347], [2491,2347], [2348,2383], [2247,2493], [2101,2507], [1993,2406], [1859,2347], [1729,2414], [1618,2510], [1473,2487], [1372,2377], [1227,2347], [1077,2340], [935,2293], [817,2199], [756,2063], [755,1912], [755,1760], [755,1608], [755,1456], [755,1304], [728,1158], [603,1081], [451,1080], [299,1076], [183,987], [180,840], [292,746], [443,740], [595,740], [723,669], [755,524], [760,372], [840,247], [981,200], [1131,200], [1281,200], [1431,200], [1581,200], [1731,200], [1881,200]] },
  ];

  // karts-pistas-grandes: sube cuando los trazados cambian tanto que los récords no se comparan. karts-curvas-complejas: 3 =
  // trazados técnicos de las pistas con `trazado: 3` (sus récords de antes pasan a recordsV2, «trazado anterior»).
  // karts-3-vueltas: 4 = carreras de 3 vueltas (los récords de 2 vueltas pasan a recordsV3, «2 vueltas»).
  const VERSION_PISTAS = 4;

  // karts-copa-espacio: `nivel` = orden de dificultad (el menú, el selector y las salas ordenan por él; 3 queda para
  // Reinos Antiguos) y `requiere: { podios }` = podios en otras copas para abrirla en el modo individual.
  const COPAS = [
    { id: 'fiesta', nivel: 1, nombre: 'Copa Fiesta', emoji: '🏆', desc: 'Pradera, desierto, hielo y volcán', pistas: ['pradera', 'desierto', 'hielo', 'volcan'] },
    { id: 'mesoamerica', nivel: 2, nombre: 'Copa Mesoamericana', emoji: '🌽', desc: 'De La Venta a Tenochtitlan', pistas: ['laventa', 'teotihuacan', 'chichen', 'tenochtitlan'] },
    { id: 'reinos', nivel: 3, nombre: 'Copa Reinos Antiguos', emoji: '🏺', desc: 'Carreras dentro de pirámides y templos (difícil)', requiere: { podios: 1 }, pistas: ['giza', 'castillo', 'karnak', 'angkor'] }, // karts-copa-reinos
    { id: 'espacio', nivel: 4, nombre: 'Copa del Espacio', emoji: '🚀', desc: 'Pistas imposibles en el espacio: la más difícil', requiere: { podios: 2 }, pistas: ['orbital', 'anillos', 'cinturon', 'nebulosa'] }, // karts-copa-espacio
  ];
  const copaPorId = id => COPAS.find(c => c.id === id) || COPAS[0]; // sin id (progreso viejo) → Copa Fiesta
  // karts-copa-espacio: copas en orden de dificultad y desbloqueo por podios en OTRAS copas (1.º a 3.º).
  const copasOrdenadas = () => COPAS.slice().sort((a, b) => a.nivel - b.nivel);
  const podiosDe = (copa, prog) => COPAS.filter(c => c.id !== copa.id && prog && prog.copas && prog.copas[c.id] && prog.copas[c.id].lugar <= 3).length;
  const podiosFaltan = (copa, prog) => (copa.requiere ? Math.max(0, copa.requiere.podios - podiosDe(copa, prog)) : 0);
  const copaDesbloqueada = (copa, prog) => podiosFaltan(copa, prog) === 0;

  // Punto a un lado de la muestra i (lado > 0 = derecha del sentido de la carrera), igual que karts.html.
  function puntoEn(M, i, lado) {
    const n = M.pts.length, p = M.pts[((i % n) + n) % n];
    return { x: p.x - Math.sin(p.a) * lado, y: p.y + Math.cos(p.a) * lado };
  }
  function muestraMasCercana(M, x, y) {
    let mejor = 0, md = Infinity;
    M.pts.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < md) { md = d; mejor = i; } });
    return mejor;
  }
  // karts-copa-reinos: tramos interiores en muestras { i0, i1 (puede ser < i0 si cruza la meta), largo (muestras), w (px
  // entre el centro y el muro), muro (0 = dos muros; 1 / -1 = solo ese lado), nombre }.
  function tramosInteriores(pista, M) {
    const n = M.pts.length;
    return (pista.interiores || []).map(t => {
      const i0 = muestraMasCercana(M, t.desde[0], t.desde[1]), i1 = muestraMasCercana(M, t.hasta[0], t.hasta[1]);
      return { i0, i1, largo: (i1 - i0 + n) % n, w: Math.round((t.ancho || 1) * pista.mitad), muro: t.muro || 0, nombre: t.nombre || '' };
    });
  }
  // Por muestra: w = medio ancho hasta el muro (0 = afuera) y lado del muro (0 = los dos). Se guarda en M por pista.
  function muroEn(pista, M) {
    M.muros = M.muros || {};
    if (M.muros[pista.id]) return M.muros[pista.id];
    const n = M.pts.length, w = new Array(n).fill(0), lado = new Array(n).fill(0);
    for (const t of tramosInteriores(pista, M)) for (let d = 0; d <= t.largo; d++) { const i = (t.i0 + d) % n; w[i] = t.w; lado[i] = t.muro; }
    return (M.muros[pista.id] = { w, lado });
  }
  // Columnas fijas en el camino (slalom): cada `cada` muestras entre `desde` y `hasta`, alternando el lado (± lado·mitad).
  function colocarColumnas(pista, M) {
    const out = [], n = M.pts.length;
    for (const c of pista.columnas || []) {
      const i0 = muestraMasCercana(M, c.desde[0], c.desde[1]), largo = (muestraMasCercana(M, c.hasta[0], c.hasta[1]) - i0 + n) % n;
      for (let d = 0, k = 0; d <= largo; d += c.cada, k++) {
        const idx = (i0 + d) % n, lado = (k % 2 ? 1 : -1) * c.lado * pista.mitad, p = puntoEn(M, idx, lado);
        out.push({ x: p.x, y: p.y, idx, lado, r: c.r || 15 });
      }
    }
    return out;
  }
  // Zonas de las mecánicas en el mapa: { tipo, idx, x, y, r, ... } (lado en veces la mitad del camino).
  // karts-copa-espacio: también por fracción de la vuelta (`f`), tramos (`tramo` → i0, i1), huecos de la rampa y de la
  // plataforma (i0, i1) y la salida de los portales (idxSalida, sx, sy).
  const HUECO_DE = { brecha: m => [2, 2 + (m.largo || 10) - 1], plataforma: m => [0, (m.largo || 14) - 1] };
  // karts-copa-reinos: la roca y la losa (compuerta de piedra) guardan `w` (medio ancho hasta el muro) y la roca su
  // `ancho` de recorrido.
  function colocarMecanicas(pista, M) {
    const n = M.pts.length, muros = pista.interiores ? muroEn(pista, M) : null;
    return (pista.mecanicas || []).map(m => {
      if (m.tramo) { const i0 = Math.round(m.tramo[0] * n), p0 = M.pts[i0]; return { ...m, idx: i0, i0, i1: Math.round(m.tramo[1] * n), x: p0.x, y: p0.y, r: 0, a: p0.a }; }
      const idx = m.f === undefined ? muestraMasCercana(M, m.cerca[0], m.cerca[1]) : Math.round(m.f * n) % n, lado = (m.lado || 0) * pista.mitad;
      const p = puntoEn(M, idx, lado), z = { ...m, idx, x: p.x, y: p.y, r: m.r || 20, a: M.pts[idx].a };
      if (HUECO_DE[m.tipo]) { const [d0, d1] = HUECO_DE[m.tipo](m); z.i0 = idx + d0; z.i1 = idx + d1; }
      if (m.tipo === 'plataforma') { z.ampPx = (m.amp || 0.65) * pista.mitad; z.medioPx = m.ancho * pista.mitad; }
      if (m.salida !== undefined) { z.idxSalida = Math.round(m.salida * n) % n; const s = puntoEn(M, z.idxSalida, lado); z.sx = s.x; z.sy = s.y; }
      if (m.tipo === 'roca' || m.tipo === 'losa') z.w = (muros && muros.w[idx]) || pista.mitad; // karts-copa-reinos
      if (m.tipo === 'roca') z.ancho = Math.round((m.amplitud || 0.6) * z.w);
      return z;
    });
  }
  // ---- karts-copa-espacio: reglas puras de las mecánicas espaciales (las usan karts.html y las pruebas de Deno) ----
  // Banderas por muestra: ABIERTO (sin barandal: se puede caer), HUECO (rampa), PLATAFORMA (hueco con plataforma) y
  // GRAVEDAD (baja). null en las pistas que no son del espacio.
  const MARCA = { ABIERTO: 1, HUECO: 2, PLATAFORMA: 4, GRAVEDAD: 8 };
  const BITS = { abierto: MARCA.ABIERTO, gravedad: MARCA.GRAVEDAD, brecha: MARCA.HUECO | MARCA.ABIERTO, plataforma: MARCA.PLATAFORMA | MARCA.ABIERTO };
  function marcasEspacio(pista, M, zonas) {
    if (!pista.espacio) return null;
    const n = M.pts.length, m = new Uint8Array(n);
    for (const z of zonas) if (BITS[z.tipo]) for (let i = z.i0; i <= z.i1; i++) m[i % n] |= BITS[z.tipo];
    return m;
  }
  // Física espacial: salto de la rampa (s y px/s mínimos), caída y remolque del dron (s), gravedad baja y antiturbo.
  const ESPACIO = { saltoS: 0.7, velSalto: 150, caidaS: 0.8, remolqueS: 1.4, gravedadSalto: 1.6, gravedadAgarre: 0.4, antiturbo: 0.6 };
  // Dónde te deja el dron: desde un hueco (o si 4 muestras atrás cae en uno), 2 muestras después del hueco; desde un
  // borde abierto, 4 muestras atrás. Las mecánicas están lejos de la meta: nunca la cruza hacia atrás.
  function rescateEn(marcas, idx) {
    const n = marcas.length, hueco = MARCA.HUECO | MARCA.PLATAFORMA;
    let i = marcas[idx] & hueco ? idx : (idx - 4 + n) % n;
    if (!(marcas[i] & hueco)) return i;
    while (marcas[i % n] & hueco) i++;
    return (i + 2) % n;
  }
  const fase = (t, periodo) => (t % periodo) / periodo * Math.PI * 2;
  // Centro de la plataforma (px desde el centro del camino) en el tiempo t: va y viene de lado.
  const ladoPlataforma = (z, t) => Math.sin(fase(t, z.periodo)) * z.ampPx;
  // Abertura de la compuerta (fracción de la mitad del camino): de 1 (abierta) a 0.3 (el centro nunca se cierra).
  const aperturaCompuerta = (z, t) => 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(fase(t, z.periodo)));
  // Tramos de adornos fijos: posiciones a ambos lados entre `desde` y `hasta`, cada `cada` muestras (karts-copa-reinos:
  // `solo` = 1 o -1, solo de ese lado, como la columnata de una galería).
  function colocarFijos(pista, M) {
    const out = [], n = M.pts.length;
    for (const f of pista.fijos || []) {
      const i0 = muestraMasCercana(M, f.desde[0], f.desde[1]), i1 = muestraMasCercana(M, f.hasta[0], f.hasta[1]);
      const largo = (i1 - i0 + n) % n, medio = Math.round(largo / 2 / f.cada) * f.cada; // `medio`: adorno distinto al centro
      for (let d = 0; d <= largo; d += f.cada) {
        const img = f.medio && d === medio ? f.medio : f.img;
        for (const s of f.solo ? [f.solo] : [-1, 1]) { const p = puntoEn(M, i0 + d, s * (pista.mitad * f.lado + f.w * 0.3)); out.push({ x: p.x, y: p.y, img, w: f.w, h: f.h, idx: (i0 + d) % n }); }
      }
    }
    return out;
  }
  // ---- karts-copa-reinos: mecánicas deterministas (solo dependen del reloj de la carrera t, en s) ----
  const faseCiclo = (z, t) => { const P = z.periodo; return ((((t + (z.desfase || 0)) % P) + P) % P) / P; };
  const ALTO_BLOQUE = 170; // escondido arriba (más alto que los muros)
  // Altura (px) del bloque que cae: escondido, baja despacio (aviso: su sombra crece), cae, queda en el piso y sube.
  function alturaBloque(z, t) {
    const f = faseCiclo(z, t);
    if (f < 0.55) return ALTO_BLOQUE;
    if (f < 0.8) return ALTO_BLOQUE - (f - 0.55) / 0.25 * 110;
    if (f < 0.86) return 60 * (1 - (f - 0.8) / 0.06);
    if (f < 0.97) return 0;
    return (f - 0.97) / 0.03 * ALTO_BLOQUE;
  }
  const bloquePeligro = (z, t) => alturaBloque(z, t) < 20;
  // Lado (px desde el centro) de la roca rodante: va y viene entre los muros.
  const ladoRoca = (z, t) => Math.sin(faseCiclo(z, t) * Math.PI * 2) * z.ancho;
  // Centro (px desde el centro del camino) de la losa (compuerta de piedra), que tapa medio ancho (w): pausa a la izquierda,
  // se desliza 0.1 del ciclo, pausa a la derecha y regresa.
  function centroCompuerta(z, t) {
    const f = faseCiclo(z, t), h = z.w / 2;
    if (f < 0.4) return -h;
    if (f < 0.5) return -h + (f - 0.4) / 0.1 * z.w;
    if (f < 0.9) return h;
    return h - (f - 0.9) / 0.1 * z.w;
  }
  // Lado (px desde el centro del camino) de la trajinera en el tiempo t: va y viene por el canal.
  const ladoTrajinera = (z, t) => Math.sin((t % z.periodo) / z.periodo * Math.PI * 2) * (z.ancho || 140);
  // Escala y desplazamiento para dibujar el trazado en un minimapa de w×h con margen m (sin deformar, centrado).
  function encuadrarMinimapa(pts, w, h, m) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const esc = Math.min((w - 2 * m) / (x1 - x0), (h - 2 * m) / (y1 - y0));
    return { esc, ox: (w - (x1 - x0) * esc) / 2 - x0 * esc, oy: (h - (y1 - y0) * esc) / 2 - y0 * esc };
  }

  // ---- karts-curvas-complejas: complejidad medible del trazado (la usan las pruebas; el juego no la necesita al correr) ----
  // Tramos de giro en un mismo sentido sobre las muestras de Arcade.muestrearPista (radio < rmax px): se ignoran los de
  // < 8° y se unen los del mismo sentido separados por ≤ 80 px. Cada curva: { sg (1 horario, -1 antihorario), i0, i1,
  // grados, rmin (px), largo (px) }.
  const angulo = a => Math.atan2(Math.sin(a), Math.cos(a));
  // Tramos crudos: muestras seguidas con el mismo signo de giro (0 = recta), desde una muestra recta.
  function tramosDeGiro(M, rmax) {
    const pts = M.pts, n = pts.length, lim = M.paso / rmax;
    const da = pts.map((_p, i) => angulo(pts[(i + 1) % n].a - pts[(i - 1 + n) % n].a) / 2);
    const signo = d => (Math.abs(d) < lim ? 0 : Math.sign(d));
    const s0 = Math.max(0, da.findIndex(d => signo(d) === 0)), tramos = [];
    for (let k = 0; k < n; k++) {
      const i = (s0 + k) % n, d = da[i], sg = signo(d), cur = tramos[tramos.length - 1];
      const r = sg ? M.paso / Math.abs(d) : Infinity;
      if (cur && sg === cur.sg) { cur.giro += d; cur.i1 = i; cur.rmin = Math.min(cur.rmin, r); } else tramos.push({ sg, i0: i, i1: i, giro: d, rmin: r });
    }
    return tramos.filter(t => t.sg);
  }
  function curvasTrazado(M, rmax = 1000) {
    const n = M.pts.length, crudas = tramosDeGiro(M, rmax), out = [];
    for (const c of crudas.filter(x => Math.abs(x.giro) >= 8 * Math.PI / 180)) {
      const u = out[out.length - 1];
      if (u && u.sg === c.sg && ((c.i0 - u.i1 + n) % n) * M.paso <= 80) { u.giro += c.giro; u.i1 = c.i1; u.rmin = Math.min(u.rmin, c.rmin); } else out.push({ ...c });
    }
    return out.map(c => ({ sg: c.sg, i0: c.i0, i1: c.i1, rmin: Math.round(c.rmin), grados: Math.round(Math.abs(c.giro) * 180 / Math.PI), largo: (((c.i1 - c.i0 + n) % n) + 1) * M.paso }));
  }
  // Resumen: giro total de la vuelta (suma de los grados de todas las curvas), curvas > 120°, espirales (≥ 360° en un
  // sentido), sacacorchos (≥ 270°), laberinto (racha más larga de giros de 60° a 120° separados ≤ 600 px), chicanas (curvas ≥ 45° de sentido contrario a ≤ 250 px) y horquillas (150° a 230°
  // con radio ≤ 220 px).
  function complejidad(M) {
    const cs = curvasTrazado(M), n = M.pts.length, gap = (a, b) => ((b.i0 - a.i1 + n) % n) * M.paso;
    let racha = 0, laberinto = 0, chicanas = 0;
    cs.forEach((c, k) => {
      const prev = cs[k - 1], noventa = c.grados >= 60 && c.grados <= 120;
      const sigue = prev && racha && gap(prev, c) <= 600;
      if (!noventa) racha = 0;
      else racha = sigue ? racha + 1 : 1;
      laberinto = Math.max(laberinto, racha);
      if (prev && prev.sg !== c.sg && prev.grados >= 45 && c.grados >= 45 && gap(prev, c) <= 250) chicanas++;
    });
    return { curvas: cs.length, giroTotal: cs.reduce((s, c) => s + c.grados, 0), mayores120: cs.filter(c => c.grados > 120).length, espirales: cs.filter(c => c.grados >= 360).length,
      sacacorchos: cs.filter(c => c.grados >= 270).length, laberinto, chicanas, horquillas: cs.filter(c => c.grados >= 150 && c.grados <= 230 && c.rmin <= 220).length };
  }
  // ---- Récords por trazado (karts-pistas-grandes, karts-curvas-complejas y karts-3-vueltas) ----
  // Sin pistasV (antes de las pistas grandes): todos los récords pasan a recordsV1 («pista chica»). Con pistasV 2: los de
  // las pistas con `trazado: 3` pasan a recordsV2 («trazado anterior») y, desde karts-3-vueltas, los demás a recordsV3
  // («2 vueltas»). Con pistasV 3: todos pasan a recordsV3 («2 vueltas»). Copas, piezas, equipo, copa en curso y los
  // archivos de antes no cambian. Devuelve 'chica', 'trazado' o 'vueltas' si archivó algún récord (hay que guardar y
  // avisar) o false.
  function migrarRecords(pr) {
    const antes = pr.pistasV;
    pr.records = pr.records || {}; pr.recordsV1 = pr.recordsV1 || {}; pr.recordsV2 = pr.recordsV2 || {}; pr.recordsV3 = pr.recordsV3 || {};
    if (antes === VERSION_PISTAS) return false;
    pr.pistasV = VERSION_PISTAS;
    if (antes !== 2 && antes !== 3) {
      pr.recordsV1 = { ...pr.records }; pr.records = {};
      return Object.keys(pr.recordsV1).length ? 'chica' : false;
    }
    let trazado = 0, vueltas = 0;
    for (const p of PISTAS) {
      if (!pr.records[p.id]) continue;
      if (antes === 2 && p.trazado === 3) { pr.recordsV2[p.id] = pr.records[p.id]; trazado++; } // karts-curvas-complejas
      else { pr.recordsV3[p.id] = pr.records[p.id]; vueltas++; } // karts-3-vueltas: de 2 vueltas
      delete pr.records[p.id];
    }
    if (vueltas) return 'vueltas';
    return trazado ? 'trazado' : false;
  }

  // ---- Copa individual y récords (karts-puntos-copas): reglas puras que usan juegos/karts.html y el servidor ----
  // Puntos por lugar en cada carrera de copa (igual que Arcade.PUNTOS_COPA, que este archivo no puede leer: se carga
  // antes) y tope de puntos de una copa: los del 1.er lugar por la copa más larga (el servidor valida con este tope).
  const PUNTOS_CARRERA = [15, 12, 10, 8, 6, 4, 2, 1];
  const PUNTOS_COPA_MAX = PUNTOS_CARRERA[0] * Math.max(...COPAS.map(c => c.pistas.length));
  const KARTS_COPA = PUNTOS_CARRERA.length; // 8 corredores en la copa individual
  // Récords válidos: de 10 s a 20 min. Una carrera más larga (pausa larga, pestaña oculta o atorado) no es récord:
  // antes el juego la anotaba y el servidor rechazaba todo el avance (progreso_invalido), copa en curso incluida.
  // karts-3-vueltas: de 15 a 20 min; con 3 vueltas debe quedar ≥ 2 veces el mayor límite de sala (≈ 8:50) y ≥ 5 veces la
  // mayor referencia (≈ 3:30), para que una carrera lenta pero real siga siendo récord (server/juegos/karts_3_vueltas_test.ts).
  const RECORD_MIN_MS = 10_000, RECORD_MAX_MS = 1_200_000;
  const copaNueva = id => ({ copa: copaPorId(id).id, carrera: 0, puntos: new Array(KARTS_COPA).fill(0), dif: 95 });
  // Anota el récord de la pista si es válido y mejor. Devuelve true si es récord nuevo.
  function anotarRecord(pr, id, ms) {
    if (!Number.isInteger(ms) || ms < RECORD_MIN_MS || ms > RECORD_MAX_MS) return false;
    pr.records = pr.records || {};
    if (pr.records[id] && pr.records[id] <= ms) return false;
    pr.records[id] = ms;
    return true;
  }
  // Suma una carrera de la copa en curso: `orden` = índices de los karts en orden de llegada, `yo` = tu índice.
  // En la última carrera cierra la copa (mejor lugar guardado). Devuelve { terminada, lugar (en la copa), puntos }.
  function sumarCarreraCopa(pr, orden, yo) {
    const cc = pr.copaEnCurso, copa = copaPorId(cc.copa);
    orden.forEach((k, i) => { if (k >= 0 && k < cc.puntos.length) cc.puntos[k] = Math.min(PUNTOS_COPA_MAX, cc.puntos[k] + (PUNTOS_CARRERA[i] || 0)); });
    cc.carrera++;
    if (cc.carrera < copa.pistas.length) return { terminada: false, lugar: null, puntos: cc.puntos[yo] };
    // Lugar en la tabla: por puntos; con empate, el orden de los karts (como el sort estable de antes).
    const pts = cc.puntos[yo], lugar = 1 + cc.puntos.filter((p, i) => p > pts || (p === pts && i < yo)).length;
    const previo = pr.copas[copa.id];
    if (!previo || lugar < previo.lugar || (lugar === previo.lugar && pts > previo.puntos)) pr.copas[copa.id] = { lugar, puntos: pts };
    pr.copaEnCurso = null;
    return { terminada: true, lugar, puntos: pts };
  }

  raiz.KartsPistas = { PISTAS, COPAS, VERSION_PISTAS, curvasTrazado, complejidad, migrarRecords, // karts-curvas-complejas
    PUNTOS_CARRERA, PUNTOS_COPA_MAX, RECORD_MIN_MS, RECORD_MAX_MS, copaNueva, anotarRecord, sumarCarreraCopa, // karts-puntos-copas
    copaPorId, puntoEn, colocarMecanicas, colocarFijos, ladoTrajinera, encuadrarMinimapa,
    tramosInteriores, muroEn, colocarColumnas, alturaBloque, bloquePeligro, ladoRoca, centroCompuerta, ALTO_BLOQUE, // karts-copa-reinos
    copasOrdenadas, copaDesbloqueada, podiosFaltan, MARCA, ESPACIO, marcasEspacio, rescateEn, ladoPlataforma, aperturaCompuerta }; // karts-copa-espacio
})(typeof window !== 'undefined' ? window : globalThis);
