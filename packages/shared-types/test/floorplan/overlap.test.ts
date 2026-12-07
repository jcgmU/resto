import {
  FloorSpace,
  Polygon,
  checkSpace,
  edgeSamplesOverlap,
} from '../../src/floorplan';

const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const lShape: Polygon = [
  [0, 0],
  [4, 0],
  [4, 2],
  [2, 2],
  [2, 4],
  [0, 4],
];

describe('floorplan space overlap detection (H1 & H2)', () => {
  describe('H1: checkSpace SPACE_OVERLAP symmetry across all 11 polygon cases', () => {
    const cases: Array<{
      name: string;
      polyA: Polygon;
      polyB: Polygon;
      overlaps: boolean;
    }> = [
      {
        name: '1. idénticos',
        polyA: rect(0, 0, 2, 2),
        polyB: rect(0, 0, 2, 2),
        overlaps: true,
      },
      {
        name: '2. idénticos orden contrario',
        polyA: rect(0, 0, 2, 2),
        polyB: [
          [0, 0],
          [0, 2],
          [2, 2],
          [2, 0],
        ],
        overlaps: true,
      },
      {
        name: '3. franja desplazada',
        polyA: rect(0, 0, 4, 2),
        polyB: rect(2, 0, 6, 2),
        overlaps: true,
      },
      {
        name: '4. dentro con 3 lados comunes',
        polyA: rect(0, 0, 4, 4),
        polyB: rect(0, 0, 4, 2),
        overlaps: true,
      },
      {
        name: '5. L y su brazo',
        polyA: lShape,
        polyB: rect(0, 0, 4, 2),
        overlaps: true,
      },
      {
        name: '6. L y rectángulo en su esquina interior',
        polyA: lShape,
        polyB: rect(1, 1, 3, 3),
        overlaps: true,
      },
      {
        name: '7. adyacentes lado entero',
        polyA: rect(0, 0, 2, 2),
        polyB: rect(2, 0, 4, 2),
        overlaps: false,
      },
      {
        name: '8. adyacentes lado parcial',
        polyA: rect(0, 0, 2, 2),
        polyB: rect(2, 1, 4, 3),
        overlaps: false,
      },
      {
        name: '9. solo esquina',
        polyA: rect(0, 0, 2, 2),
        polyB: rect(2, 2, 4, 4),
        overlaps: false,
      },
      {
        name: '10. L y rectángulo en su hueco',
        polyA: lShape,
        polyB: rect(2, 2, 4, 4),
        overlaps: false,
      },
      {
        name: '11. separados',
        polyA: rect(0, 0, 2, 2),
        polyB: rect(3, 3, 5, 5),
        overlaps: false,
      },
    ];

    it.each(cases)('$name (A vs B and B vs A)', ({ polyA, polyB, overlaps }) => {
      const spaceA: FloorSpace = { id: 'sp-a', name: 'Espacio A', polygon: polyA };
      const spaceB: FloorSpace = { id: 'sp-b', name: 'Espacio B', polygon: polyB };

      const errAB = checkSpace(spaceA, [spaceB]);
      const errBA = checkSpace(spaceB, [spaceA]);

      if (overlaps) {
        expect(errAB).toEqual({
          code: 'SPACE_OVERLAP',
          spaceId: 'sp-a',
          otherSpaceId: 'sp-b',
          otherSpaceName: 'Espacio B',
        });
        expect(errBA).toEqual({
          code: 'SPACE_OVERLAP',
          spaceId: 'sp-b',
          otherSpaceId: 'sp-a',
          otherSpaceName: 'Espacio A',
        });
      } else {
        expect(errAB).toBeNull();
        expect(errBA).toBeNull();
      }
    });
  });

  describe('H2: edgeSamplesOverlap direct tests', () => {
    it('returns true for identical rectangles', () => {
      const a = rect(0, 0, 2, 2);
      const b = rect(0, 0, 2, 2);
      expect(edgeSamplesOverlap(a, b)).toBe(true);
      expect(edgeSamplesOverlap(b, a)).toBe(true);
    });

    it('returns false for adjacent rectangles sharing an edge', () => {
      const a = rect(0, 0, 2, 2);
      const b = rect(2, 0, 4, 2);
      expect(edgeSamplesOverlap(a, b)).toBe(false);
      expect(edgeSamplesOverlap(b, a)).toBe(false);
    });

    it('returns true for displaced collinear band overlap (franja)', () => {
      const a = rect(0, 0, 4, 2);
      const b = rect(2, 0, 6, 2);
      expect(edgeSamplesOverlap(a, b)).toBe(true);
      expect(edgeSamplesOverlap(b, a)).toBe(true);
    });
  });
});
