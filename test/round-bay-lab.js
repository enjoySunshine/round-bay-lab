/**
 * Acceptance tests for the round-bay-lab story:
 * L-shaped site + maximal round lamp, separate triangular box + round label,
 * and regression invariants for arc faces and boolean operations.
 */
import { expect } from 'chai';
import Flatten, {
  Point,
  Polygon,
  circle,
  BooleanOperations,
  ray_shoot
} from '../index';

const Lab = require('../round-bay/geometry');

const { unify, intersect, subtract } = BooleanOperations;

describe('#round-bay-lab geometry acceptance', function () {
  const report = Lab.evaluateAll();

  it('passes every shared geometry and point check', function () {
    expect(report.allPass).to.equal(true);
    expect(report.failed).to.equal(0);
    expect(report.passed).to.equal(31);
  });

  it('keeps the L-shaped site vertices, CCW order and area 88', function () {
    expect(Lab.SITE.vertices).to.deep.equal([
      [0, 0], [14, 0], [14, 4], [8, 4], [8, 8], [0, 8]
    ]);
    expect(Lab.signedArea(Lab.SITE.vertices)).to.be.closeTo(88, 1e-10);
    expect(Lab.signedArea(Lab.SITE.vertices)).to.be.greaterThan(0);
  });

  it('places the maximal lamp at (4,4) with radius 4 and four contacts', function () {
    const lamp = Lab.SITE.lamp;
    expect(lamp.center).to.deep.equal([4, 4]);
    expect(lamp.radius).to.equal(4);
    expect(lamp.diameter).to.equal(8);

    const clearance = Lab.distanceToBoundary(lamp.center, Lab.SITE.vertices);
    expect(clearance.distance).to.be.closeTo(4, 1e-10);

    const contacts = Lab.circleBoundaryContacts(lamp.center, lamp.radius, Lab.SITE.vertices);
    const keys = contacts.uniquePoints.map(Lab.formatPoint).sort();
    expect(keys).to.deep.equal(['(0,4)', '(4,0)', '(4,8)', '(8,4)'].sort());

    const cornerRecords = contacts.records.filter((record) =>
      Lab.distance(record.point, [8, 4]) < 1e-7 && (record.edgeIndex === 2 || record.edgeIndex === 3)
    );
    expect(cornerRecords).to.have.length(2);
  });

  it('rejects radius 4.1 and shows the right wing cannot hold radius 4', function () {
    expect(Lab.distanceToBoundary([4, 4], Lab.SITE.vertices).distance).to.be.closeTo(4, 1e-10);
    expect(Lab.SITE.rightWing.maxInradius).to.equal(2);
    expect(Lab.SITE.rightWing.maxInradius).to.be.lessThan(Lab.SITE.lamp.radius);
  });

  it('classifies the three site check points with the quoted four-decimal distances', function () {
    const wing = Lab.SITE.points.find((item) => item.id === 'wing-person');
    const wall = Lab.SITE.points.find((item) => item.id === 'wall-middle');
    const outside = Lab.SITE.points.find((item) => item.id === 'outside-northeast');

    expect(Lab.classifyPolygonPoint(wing.point, Lab.SITE.vertices).state).to.equal('inside');
    expect(Lab.distance(wing.point, Lab.SITE.lamp.center)).to.be.closeTo(Math.sqrt(68), 1e-12);
    expect(Lab.fixed4(Lab.distance(wing.point, Lab.SITE.lamp.center))).to.equal('8.2462');

    expect(Lab.classifyPolygonPoint(wall.point, Lab.SITE.vertices).state).to.equal('boundary');
    expect(Lab.fixed4(Lab.distance(wall.point, Lab.SITE.lamp.center))).to.equal('4.4721');

    expect(Lab.classifyPolygonPoint(outside.point, Lab.SITE.vertices).state).to.equal('outside');
  });

  it('keeps the triangular box area 24 and its independent label at (2,2), r=2', function () {
    expect(Lab.BOX.vertices).to.deep.equal([[0, 0], [6, 0], [0, 8]]);
    expect(Lab.signedArea(Lab.BOX.vertices)).to.be.closeTo(24, 1e-10);
    expect(Lab.BOX.label.center).to.deep.equal([2, 2]);
    expect(Lab.BOX.label.radius).to.equal(2);

    const contacts = Lab.circleBoundaryContacts(Lab.BOX.label.center, Lab.BOX.label.radius, Lab.BOX.vertices);
    const keys = contacts.uniquePoints.map(Lab.formatPoint).sort();
    expect(keys).to.deep.equal(['(0,2)', '(2,0)', '(3.6,3.2)'].sort());

    const outside = Lab.BOX.outsidePoint;
    expect(Lab.classifyPolygonPoint(outside.point, Lab.BOX.vertices).state).to.equal('outside');
    expect(Lab.fixed4(Lab.distance(outside.point, Lab.BOX.label.center))).to.equal('4.2426');
  });
});

describe('#round-bay-lab flatten-js cross-checks', function () {
  const site = new Polygon(Lab.SITE.vertices.map(([x, y]) => new Point(x, y)));
  const box = new Polygon(Lab.BOX.vertices.map(([x, y]) => new Point(x, y)));

  it('computes the library areas and CCW orientation', function () {
    expect(site.area()).to.be.closeTo(88, 1e-9);
    expect(box.area()).to.be.closeTo(24, 1e-9);
    expect([...site.faces][0].orientation()).to.equal(Flatten.ORIENTATION.CCW);
    expect([...box.faces][0].orientation()).to.equal(Flatten.ORIENTATION.CCW);
  });

  it('uses ray shooting and point distance for the story points', function () {
    expect(site.contains(new Point(12, 2))).to.equal(true);
    expect(ray_shoot(site, new Point(8, 6))).to.equal(Flatten.BOUNDARY);
    expect(ray_shoot(site, new Point(9, 6))).to.equal(Flatten.OUTSIDE);
    expect(box.contains(new Point(5, 5))).to.equal(false);

    expect(new Point(12, 2).distanceTo(new Point(4, 4))[0].toFixed(4)).to.equal('8.2462');
    expect(new Point(8, 6).distanceTo(new Point(4, 4))[0].toFixed(4)).to.equal('4.4721');
    expect(new Point(5, 5).distanceTo(new Point(2, 2))[0].toFixed(4)).to.equal('4.2426');
  });

  it('preserves straight polygon areas through union, intersection and subtraction', function () {
    const unionResult = unify(site, box);
    const intersectionResult = intersect(site, box);
    const subtractionResult = subtract(site, box);

    expect(unionResult.area()).to.be.closeTo(88, 1e-8);
    expect(intersectionResult.area()).to.be.closeTo(24, 1e-8);
    expect(subtractionResult.area()).to.be.closeTo(64, 1e-8);
    expect(site.area()).to.be.closeTo(88, 1e-10);
    expect(box.area()).to.be.closeTo(24, 1e-10);
  });

  it('preserves an old arc face center, radius and area after all boolean operations', function () {
    const oldArc = new Polygon();
    oldArc.addFace([circle(new Point(-3, -3), 1.5).toArc(Flatten.CW)]);
    const oldRect = new Polygon([
      new Point(-5, -5), new Point(-1, -5),
      new Point(-1, -1), new Point(-5, -1)
    ]);

    const areaBefore = oldArc.area();
    const arcBefore = [...oldArc.faces][0].first.shape;
    const centerBefore = { x: arcBefore.center.x, y: arcBefore.center.y };
    const radiusBefore = arcBefore.r;
    const rectAreaBefore = oldRect.area();

    expect(unify(oldArc, oldRect).area()).to.be.closeTo(16, 1e-8);
    expect(intersect(oldArc, oldRect).area()).to.be.closeTo(2.25 * Math.PI, 1e-8);
    expect(subtract(oldArc, oldRect).area()).to.be.closeTo(0, 1e-8);

    const arcAfter = [...oldArc.faces][0].first.shape;
    expect(oldArc.area()).to.be.closeTo(areaBefore, 1e-12);
    expect(oldArc.area()).to.be.closeTo(2.25 * Math.PI, 1e-10);
    expect(arcAfter.center.x).to.equal(centerBefore.x);
    expect(arcAfter.center.y).to.equal(centerBefore.y);
    expect(arcAfter.center.x).to.equal(-3);
    expect(arcAfter.center.y).to.equal(-3);
    expect(arcAfter.r).to.be.closeTo(radiusBefore, 1e-12);
    expect(arcAfter.r).to.be.closeTo(1.5, 1e-12);
    expect(oldRect.area()).to.be.closeTo(rectAreaBefore, 1e-12);
    expect(oldRect.area()).to.be.closeTo(16, 1e-10);
  });
});
