/*!
 * round-bay / geometry.js
 * 圆灯翼地与三角箱圆标的同源几何核对核心。
 *
 * 数学坐标约定：x 向右、y 向上；题述顶点序列按逆时针给出。
 * 本文件同时供浏览器页面（window.RoundBayLab）和 Node 校验脚本使用，
 * 不依赖任何外部包，也不把圆灯与三角圆标合并成同一张圆。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RoundBayLab = factory();
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var EPS = 1e-9;
  var CONTACT_EPS = 1e-7;

  function point(value) {
    return Array.isArray(value) ? { x: value[0], y: value[1] } : { x: value.x, y: value.y };
  }

  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function mul(a, k) { return { x: a.x * k, y: a.y * k }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function distance(aValue, bValue) {
    var a = point(aValue);
    var b = point(bValue);
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function approx(a, b, tol) { return Math.abs(a - b) <= (tol == null ? EPS : tol); }
  function fixed4(value) { return Number(value).toFixed(4); }

  /** 鞋带公式；CCW 顶点在数学坐标系下返回正面积。 */
  function signedArea(vertices) {
    var verts = vertices.map(point);
    var twice = 0;
    for (var i = 0; i < verts.length; i++) {
      var a = verts[i];
      var b = verts[(i + 1) % verts.length];
      twice += a.x * b.y - b.x * a.y;
    }
    return twice / 2;
  }

  /** 点到线段的最近点与距离。 */
  function pointSegmentDistance(pValue, aValue, bValue) {
    var p = point(pValue), a = point(aValue), b = point(bValue);
    var ab = sub(b, a);
    var lengthSq = dot(ab, ab) || 1;
    var t = dot(sub(p, a), ab) / lengthSq;
    t = Math.max(0, Math.min(1, t));
    var closest = add(a, mul(ab, t));
    return { distance: distance(p, closest), closest: closest, t: t };
  }

  /** 点到闭合多边形边界（所有直线边）的最短距离。 */
  function distanceToBoundary(pValue, vertices) {
    var p = point(pValue);
    var verts = vertices.map(point);
    var best = { distance: Infinity, closest: null, edgeIndex: -1, t: null };
    for (var i = 0; i < verts.length; i++) {
      var result = pointSegmentDistance(p, verts[i], verts[(i + 1) % verts.length]);
      if (result.distance < best.distance) {
        best = {
          distance: result.distance,
          closest: result.closest,
          edgeIndex: i,
          t: result.t
        };
      }
    }
    return best;
  }

  /** 射线法点在多边形内；边界关系由 classifyPolygonPoint 单独处理。 */
  function pointInPolygon(pValue, vertices) {
    var p = point(pValue);
    var verts = vertices.map(point);
    var inside = false;
    for (var i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      var a = verts[i];
      var b = verts[j];
      if ((a.y > p.y) !== (b.y > p.y)) {
        var xAtRay = a.x + (b.x - a.x) * (p.y - a.y) / ((b.y - a.y) || EPS);
        if (p.x < xAtRay) inside = !inside;
      }
    }
    return inside;
  }

  function classifyPolygonPoint(p, vertices, eps) {
    var tolerance = eps == null ? 1e-8 : eps;
    var boundary = distanceToBoundary(p, vertices);
    if (boundary.distance <= tolerance) {
      return { state: 'boundary', distanceToBoundary: boundary.distance, closest: boundary.closest };
    }
    return {
      state: pointInPolygon(p, vertices) ? 'inside' : 'outside',
      distanceToBoundary: boundary.distance,
      closest: boundary.closest
    };
  }

  /** 圆与一条线段的全部交点（含切点与端点），参数 t 限定在 [0,1]。 */
  function circleSegmentContacts(centerValue, radius, aValue, bValue) {
    var center = point(centerValue), a = point(aValue), b = point(bValue);
    var d = sub(b, a);
    var f = sub(a, center);
    var A = dot(d, d);
    if (A < EPS) return [];
    var B = 2 * dot(f, d);
    var C = dot(f, f) - radius * radius;
    var discriminant = B * B - 4 * A * C;
    if (discriminant < -1e-10) return [];
    var root = Math.sqrt(Math.max(0, discriminant));
    var ts = [(-B - root) / (2 * A), (-B + root) / (2 * A)];
    var contacts = [];
    ts.forEach(function (tRaw) {
      if (tRaw < -1e-10 || tRaw > 1 + 1e-10) return;
      var t = Math.max(0, Math.min(1, tRaw));
      var q = add(a, mul(d, t));
      if (!contacts.some(function (existing) { return distance(existing.point, q) < CONTACT_EPS; })) {
        contacts.push({ point: q, t: t });
      }
    });
    return contacts;
  }

  /** 圆与闭合直线多边形边界的接触记录；同一顶点被两条边共享时保留边记录。 */
  function circleBoundaryContacts(center, radius, vertices) {
    var verts = vertices.map(point);
    var records = [];
    var unique = [];
    for (var i = 0; i < verts.length; i++) {
      var hits = circleSegmentContacts(center, radius, verts[i], verts[(i + 1) % verts.length]);
      hits.forEach(function (hit) {
        var record = { edgeIndex: i, point: hit.point, t: hit.t };
        records.push(record);
        if (!unique.some(function (q) { return distance(q, hit.point) < CONTACT_EPS; })) {
          unique.push(hit.point);
        }
      });
    }
    return { records: records, uniquePoints: unique };
  }

  function makeCheck(id, group, label, expected, actual, pass, detail) {
    return { id: id, group: group, label: label, expected: expected, actual: actual, pass: !!pass, detail: detail || '' };
  }

  var SITE = {
    id: 'round-bay-site',
    name: '带右翼的 L 形场地',
    vertices: [
      [0, 0], [14, 0], [14, 4], [8, 4], [8, 8], [0, 8]
    ],
    expectedArea: 88,
    leftSquare: { xmin: 0, xmax: 8, ymin: 0, ymax: 8, side: 8, maxInradius: 4, center: [4, 4] },
    rightWing: { xmin: 8, xmax: 14, ymin: 0, ymax: 4, width: 6, height: 4, maxInradius: 2 },
    lamp: {
      id: 'round-lamp',
      name: '圆灯',
      center: [4, 4],
      radius: 4,
      diameter: 8,
      contacts: [
        { id: 'bottom', label: '底边贴点', point: [4, 0], edgeIndex: 0 },
        { id: 'left', label: '左边贴点', point: [0, 4], edgeIndex: 5 },
        { id: 'top', label: '顶边贴点', point: [4, 8], edgeIndex: 4 },
        { id: 'inner-corner', label: '内角贴点', point: [8, 4], edgeIndex: 2 }
      ]
    },
    points: [
      {
        id: 'wing-person', label: '右翼站立点', point: [12, 2],
        siteState: 'inside', lampState: 'outside', quotedDistance: '8.2462',
        exactDistance: Math.sqrt(68)
      },
      {
        id: 'wall-middle', label: '内墙中段', point: [8, 6],
        siteState: 'boundary', lampState: 'outside', quotedDistance: '4.4721',
        exactDistance: Math.sqrt(20)
      },
      {
        id: 'outside-northeast', label: '地界外空点', point: [9, 6],
        siteState: 'outside', lampState: 'outside', quotedDistance: '5.3852',
        exactDistance: Math.sqrt(29)
      }
    ]
  };

  var BOX = {
    id: 'triangle-box',
    name: '三角箱与圆标（独立工单）',
    vertices: [[0, 0], [6, 0], [0, 8]],
    expectedArea: 24,
    legs: { horizontal: 6, vertical: 8, hypotenuse: 10 },
    label: {
      id: 'round-label',
      name: '圆标',
      center: [2, 2],
      radius: 2,
      contacts: [
        { id: 'leg-bottom', label: '直角底边切点', point: [2, 0], edgeIndex: 0 },
        { id: 'hypotenuse', label: '斜边切点', point: [18 / 5, 16 / 5], edgeIndex: 1 },
        { id: 'leg-left', label: '直角左边切点', point: [0, 2], edgeIndex: 2 }
      ]
    },
    outsidePoint: {
      id: 'box-outside', label: '箱外点', point: [5, 5],
      expectedBoxState: 'outside', quotedDistance: '4.2426', exactDistance: Math.sqrt(18)
    }
  };

  function evaluateSite() {
    var checks = [];
    var area = signedArea(SITE.vertices);
    checks.push(makeCheck('site-area', '场地', '场地面积为 88', '88', fixed4(area), approx(area, SITE.expectedArea, 1e-10)));
    checks.push(makeCheck('site-ccw', '场地', '题述顶点序列为逆时针', '正有向面积', area > 0, area > 0, 'signedArea=' + area));

    var lamp = SITE.lamp;
    checks.push(makeCheck('lamp-center', '圆灯', '圆心固定为 (4, 4)', '(4,4)', lamp.center.join(','),
      lamp.center[0] === 4 && lamp.center[1] === 4));
    checks.push(makeCheck('lamp-radius', '圆灯', '半径收到最大且为 4', '4', String(lamp.radius), lamp.radius === 4));
    checks.push(makeCheck('lamp-diameter', '圆灯', '直径为 8，横亘左侧方地', '8', String(lamp.diameter), lamp.diameter === 2 * lamp.radius));

    var centerBoundary = distanceToBoundary(lamp.center, SITE.vertices);
    checks.push(makeCheck('lamp-clearance', '圆灯', '圆心到地界最近距离等于半径 4', '4.0000',
      fixed4(centerBoundary.distance), approx(centerBoundary.distance, 4, 1e-10),
      '最近边索引=' + centerBoundary.edgeIndex));
    checks.push(makeCheck('lamp-contained', '圆灯', 'r=4 的整圆不越出闭合场地', '边界距离 ≥ r',
      fixed4(centerBoundary.distance), centerBoundary.distance + EPS >= lamp.radius));

    var tooLarge = distanceToBoundary([4, 4], SITE.vertices);
    checks.push(makeCheck('lamp-r41', '圆灯', '半径 4.1 会压出地界', ' clearance 0.1000',
      fixed4(lamp.radius + 0.1 - tooLarge.distance), approx(tooLarge.distance, 4, 1e-10) && lamp.radius + 0.1 > tooLarge.distance));
    checks.push(makeCheck('wing-max', '右翼', '翼高只有 4，翼内最大圆半径为 2', '2', String(SITE.rightWing.maxInradius),
      SITE.rightWing.height === 4 && SITE.rightWing.maxInradius === SITE.rightWing.height / 2));
    checks.push(makeCheck('wing-no-r4', '右翼', '右翼放不进半径 4 的灯罩', '2 < 4',
      SITE.rightWing.maxInradius + ' < ' + lamp.radius, SITE.rightWing.maxInradius < lamp.radius));
    checks.push(makeCheck('square-max', '左侧方地', '边长 8 的方地可容纳半径 4 的圆', '4',
      String(SITE.leftSquare.maxInradius), SITE.leftSquare.side / 2 === SITE.leftSquare.maxInradius));

    lamp.contacts.forEach(function (contact) {
      var dCenter = distance(contact.point, lamp.center);
      var bd = distanceToBoundary(contact.point, SITE.vertices);
      var onExpectedEdge = bd.edgeIndex === contact.edgeIndex ||
        circleSegmentContacts(lamp.center, lamp.radius, SITE.vertices[contact.edgeIndex],
          SITE.vertices[(contact.edgeIndex + 1) % SITE.vertices.length])
          .some(function (hit) { return distance(hit.point, contact.point) < CONTACT_EPS; });
      checks.push(makeCheck(
        'contact-' + contact.id, '贴点', contact.label + ' ' + formatPoint(contact.point),
        'd=4 且在界线上', 'd=' + fixed4(dCenter) + ', boundary=' + fixed4(bd.distance),
        approx(dCenter, lamp.radius, 1e-10) && approx(bd.distance, 0, 1e-8) && onExpectedEdge
      ));
    });

    var boundaryContacts = circleBoundaryContacts(lamp.center, lamp.radius, SITE.vertices);
    var expectedContactKeys = lamp.contacts.map(function (c) { return formatPoint(c.point); }).sort();
    var actualContactKeys = boundaryContacts.uniquePoints.map(formatPoint).sort();
    checks.push(makeCheck('lamp-contact-set', '贴点', '整圆与地界恰有四个接触点',
      expectedContactKeys.join(' / '), actualContactKeys.join(' / '),
      actualContactKeys.length === expectedContactKeys.length &&
      expectedContactKeys.every(function (key) { return actualContactKeys.indexOf(key) >= 0; })));

    var cornerRecords = boundaryContacts.records.filter(function (r) {
      return distance(r.point, [8, 4]) < CONTACT_EPS && (r.edgeIndex === 2 || r.edgeIndex === 3);
    });
    checks.push(makeCheck('inner-corner-only', '内角 (8,4)', '灯罩与内角只在 (8,4) 相贴，且同时落在两条内角边端点',
      'edge 2/3 records', cornerRecords.length + ' records', cornerRecords.length === 2));

    SITE.points.forEach(function (item) {
      var classification = classifyPolygonPoint(item.point, SITE.vertices);
      var dLamp = distance(item.point, lamp.center);
      var lampState = dLamp <= lamp.radius + 1e-9 ? 'boundary-or-inside' : 'outside';
      var distanceOk = fixed4(dLamp) === item.quotedDistance && Math.abs(dLamp - Number(item.quotedDistance)) < 0.001;
      checks.push(makeCheck(
        'site-point-' + item.id, '核对点', item.label + ' ' + formatPoint(item.point),
        '场地=' + item.siteState + '；圆灯=' + item.lampState + '；距离 ' + item.quotedDistance,
        '场地=' + classification.state + '；圆灯=' + lampState + '；d=' + fixed4(dLamp),
        classification.state === item.siteState && lampState === item.lampState && distanceOk,
        'exact=' + dLamp
      ));
    });

    return { data: SITE, area: area, checks: checks, contacts: boundaryContacts };
  }

  function evaluateBox() {
    var checks = [];
    var area = signedArea(BOX.vertices);
    checks.push(makeCheck('box-area', '三角箱', '三角箱面面积为 24（6×8/2）', '24', fixed4(area),
      approx(area, BOX.expectedArea, 1e-10) && approx(area, BOX.legs.horizontal * BOX.legs.vertical / 2, 1e-10)));
    checks.push(makeCheck('box-ccw', '三角箱', '三角顶点序列为逆时针', '正有向面积', area > 0, area > 0));

    var label = BOX.label;
    checks.push(makeCheck('label-center', '圆标', '圆标圆心固定为 (2, 2)', '(2,2)', label.center.join(','),
      label.center[0] === 2 && label.center[1] === 2));
    checks.push(makeCheck('label-radius', '圆标', '圆标半径就是 2', '2', String(label.radius), label.radius === 2));

    var sideDistances = BOX.vertices.map(function (v, i) {
      return pointSegmentDistance(label.center, v, BOX.vertices[(i + 1) % BOX.vertices.length]).distance;
    });
    checks.push(makeCheck('label-side-distances', '圆标', '圆心到三条箱边的距离均为 2', '2 / 2 / 2',
      sideDistances.map(fixed4).join(' / '), sideDistances.every(function (d) { return approx(d, 2, 1e-10); })));

    label.contacts.forEach(function (contact) {
      var dCenter = distance(contact.point, label.center);
      var bd = distanceToBoundary(contact.point, BOX.vertices);
      var edgeHit = circleSegmentContacts(label.center, label.radius,
        BOX.vertices[contact.edgeIndex], BOX.vertices[(contact.edgeIndex + 1) % BOX.vertices.length])
        .some(function (hit) { return distance(hit.point, contact.point) < CONTACT_EPS; });
      checks.push(makeCheck(
        'label-contact-' + contact.id, '圆标贴点', contact.label + ' ' + formatPoint(contact.point),
        'd=2 且在箱边上', 'd=' + fixed4(dCenter) + ', boundary=' + fixed4(bd.distance),
        approx(dCenter, label.radius, 1e-10) && approx(bd.distance, 0, 1e-8) && edgeHit
      ));
    });

    var contacts = circleBoundaryContacts(label.center, label.radius, BOX.vertices);
    var expectedKeys = label.contacts.map(function (c) { return formatPoint(c.point); }).sort();
    var actualKeys = contacts.uniquePoints.map(formatPoint).sort();
    checks.push(makeCheck('label-contact-set', '圆标', '圆标恰好贴着两条直角边和斜边',
      expectedKeys.join(' / '), actualKeys.join(' / '),
      actualKeys.length === 3 && expectedKeys.every(function (key) { return actualKeys.indexOf(key) >= 0; })));

    // 斜边方程为 4x + 3y = 24；圆心 (2,2) 到它的距离为 |8+6-24|/5 = 2。
    var hypA = BOX.vertices[1], hypB = BOX.vertices[2];
    var lineValueAtCenter = 4 * label.center[0] + 3 * label.center[1] - 24;
    checks.push(makeCheck('hypotenuse-equation', '斜边', '斜边满足 4x + 3y = 24，圆心侧距离为 2',
      '|−10|/5 = 2', 'lineValue=' + lineValueAtCenter + ', d=' + fixed4(Math.abs(lineValueAtCenter) / 5),
      lineValueAtCenter === -10 && approx(Math.abs(lineValueAtCenter) / 5, 2, 1e-10),
      'hypotenuse endpoints=' + formatPoint(hypA) + ' -> ' + formatPoint(hypB)));

    var outside = BOX.outsidePoint;
    var classification = classifyPolygonPoint(outside.point, BOX.vertices);
    var dLabel = distance(outside.point, label.center);
    checks.push(makeCheck('box-outside-point', '箱外点', ' (5,5) 在三角箱外且圆标盖不到',
      'box=outside；label=outside；d=' + outside.quotedDistance,
      'box=' + classification.state + '；d=' + fixed4(dLabel),
      classification.state === outside.expectedBoxState && fixed4(dLabel) === outside.quotedDistance && dLabel > label.radius,
      'exact=' + dLabel));

    return { data: BOX, area: area, checks: checks, contacts: contacts };
  }

  function formatPoint(p) {
    var q = point(p);
    function formatNumber(n) {
      return Math.abs(n - Math.round(n)) < 1e-10 ? String(Math.round(n)) : String(Number(n.toFixed(4)));
    }
    return '(' + formatNumber(q.x) + ',' + formatNumber(q.y) + ')';
  }

  function evaluateAll() {
    var site = evaluateSite();
    var box = evaluateBox();
    var checks = site.checks.concat(box.checks);
    var passed = checks.filter(function (c) { return c.pass; }).length;
    return {
      version: '1.0.0',
      site: site,
      box: box,
      checks: checks,
      passed: passed,
      failed: checks.length - passed,
      allPass: checks.every(function (c) { return c.pass; })
    };
  }

  return {
    VERSION: '1.0.0',
    EPS: EPS,
    SITE: SITE,
    BOX: BOX,
    point: point,
    add: add,
    sub: sub,
    mul: mul,
    dot: dot,
    distance: distance,
    approx: approx,
    fixed4: fixed4,
    formatPoint: formatPoint,
    signedArea: signedArea,
    pointSegmentDistance: pointSegmentDistance,
    distanceToBoundary: distanceToBoundary,
    pointInPolygon: pointInPolygon,
    classifyPolygonPoint: classifyPolygonPoint,
    circleSegmentContacts: circleSegmentContacts,
    circleBoundaryContacts: circleBoundaryContacts,
    evaluateSite: evaluateSite,
    evaluateBox: evaluateBox,
    evaluateAll: evaluateAll
  };
});
