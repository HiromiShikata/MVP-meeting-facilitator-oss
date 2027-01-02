export interface InterviewTokenCrypto {
	signBookingId(bookingId: string): Promise<string>;
	hash(value: string): Promise<string>;
}
