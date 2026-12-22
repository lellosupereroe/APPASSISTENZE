import { GeoTIFFImage } from 'geotiff';

/**
 * Correzione per i GeoTIFF georeferenziati con la sola "ModelTransformation" (es. quelli scaricati dal
 * WMS della Provincia di Trento): la libreria cambia segno alla risoluzione verticale, che è già negativa,
 * e la foto finisce fuori posto (capovolta sopra la sua area).
 */
type Img = { fileDirectory: { getValue: (name: string) => number[] | undefined } };
const proto = GeoTIFFImage.prototype as unknown as { getResolution: (this: Img, ref?: unknown) => number[] };
const original = proto.getResolution;
proto.getResolution = function (this: Img, ref?: unknown) {
  const mt = this.fileDirectory.getValue('ModelTransformation');
  const scale = this.fileDirectory.getValue('ModelPixelScale');
  if (!scale && mt && mt[1] === 0 && mt[4] === 0) return [mt[0], mt[5], mt[10]];
  return original.call(this, ref);
};
