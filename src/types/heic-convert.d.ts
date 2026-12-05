declare module "heic-convert" {
  export default function convert(opts: {
    buffer: ArrayBuffer | Buffer;
    format: "JPEG" | "PNG";
    quality?: number;
  }): Promise<Buffer>;
}
