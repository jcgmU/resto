describe('main entrypoint (@packages/ui-components)', () => {
  test('does not load framer-motion and excludes Modal/BottomSheet while exporting Button', () => {
    let mainEntry: Record<string, unknown> | undefined;

    jest.isolateModules(() => {
      jest.doMock('framer-motion', () => {
        throw new Error('framer-motion must not be loaded by main entrypoint');
      });
      mainEntry = require('../src');
    });

    expect(mainEntry).toBeDefined();
    expect(typeof mainEntry?.Button).toBe('function');
    expect(mainEntry?.Modal).toBeUndefined();
    expect(mainEntry?.BottomSheet).toBeUndefined();
  });
});
