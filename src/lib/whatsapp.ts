import { formatIstDateOnly, formatIstTimeOnly } from './time';

export function buildWhatsAppUrl(params: {
  whatsappNumber: string;
  posterName: string;
  myName: string;
  myYearLabel: string;
  origin: string;
  destination: string;
  departureTimeIso: string;
}): string {
  const cleanNumber = params.whatsappNumber.replace(/\D/g, '').slice(-10);
  const dateLabel = formatIstDateOnly(params.departureTimeIso);
  const timeLabel = formatIstTimeOnly(params.departureTimeIso);

  const message =
    `Hi ${params.posterName}, I'm ${params.myName} (${params.myYearLabel}) from BPHC Cab Pool. ` +
    `Saw your ride from ${params.origin} to ${params.destination} on ${dateLabel} at ${timeLabel}—are you still looking for a co-traveler?`;

  return `https://wa.me/91${cleanNumber}?text=${encodeURIComponent(message)}`;
}
