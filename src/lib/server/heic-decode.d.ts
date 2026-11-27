// Type description for the heic-decode package, which ships without one.
// Matches the API in its README: decode({ buffer }) -> { width, height, data (RGBA) }.

declare module 'heic-decode' {
	type DecodedImage = { width: number; height: number; data: Uint8ClampedArray };
	function decode(input: { buffer: Uint8Array | ArrayBuffer }): Promise<DecodedImage>;
	export default decode;
}
