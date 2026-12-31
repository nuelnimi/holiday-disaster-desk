import { bandRows, cloth, YARN } from './knit.js';
/** Knits the sweater into a picture and saves it, for sharing. */
export async function savePicture(bands) {
  await document.fonts.load('60px Caprasimo'); const rows = ['tree', ...bands.slice(-7)].flatMap((b) => bandRows(b, 60)), k = cloth(rows, 18, 15), c = document.createElement('canvas'); c.width = 1080; c.height = Math.max(1080, k.height + 330); const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = YARN.ink; g.textAlign = 'center'; g.font = '62px Caprasimo'; g.fillText(`I survived ${bands.length} disaster${bands.length === 1 ? '' : 's'}`, 540, 115); g.drawImage(k, 0, 170); g.font = '34px "Instrument Sans Variable"'; g.fillText('Knitted by Purl at the Holiday Disaster Desk', 540, 170 + k.height + 85);
  const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'my-disaster-sweater.png'; a.click();
}
