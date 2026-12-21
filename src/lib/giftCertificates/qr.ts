import QRCode from 'qrcode';

export async function createGiftCertificateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 480,
    color: { dark: '#0B0F17', light: '#FFFFFF' },
  });
}
