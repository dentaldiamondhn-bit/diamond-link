import { buildGiftCertificateFilename } from './presentation.ts';

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo generar la imagen de la tarjeta de regalo'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      0.95,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo convertir la imagen de la tarjeta de regalo'));
    reader.readAsDataURL(blob);
  });
}

function triggerDownload(objectUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function exportGiftCertificateJpg(canvas: HTMLCanvasElement, folio: string): Promise<void> {
  const blob = await canvasToJpegBlob(canvas);
  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerDownload(objectUrl, buildGiftCertificateFilename(folio, 'jpg'));
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function exportGiftCertificatePdf(canvas: HTMLCanvasElement, folio: string): Promise<void> {
  const blob = await canvasToJpegBlob(canvas);
  const dataUrl = await blobToDataUrl(blob);

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [1080, 1920] });
  pdf.addImage(dataUrl, 'JPEG', 0, 0, 1080, 1920);

  const objectUrl = URL.createObjectURL(pdf.output('blob'));
  try {
    triggerDownload(objectUrl, buildGiftCertificateFilename(folio, 'pdf'));
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
