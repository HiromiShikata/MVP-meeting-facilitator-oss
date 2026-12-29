import { toDataURL } from "qrcode";

export function toTotpQrCodeDataUrl(otpAuthUri: string): Promise<string> {
	return toDataURL(otpAuthUri);
}
