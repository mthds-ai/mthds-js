/**
 * The file-format tokens the standard pins at MTHDS `11.2.0` — mirror of
 * `mthds/protocol/file_formats.py`, from "File Formats"
 * (`mthds/docs/spec/mthds-format.md#file-formats`).
 *
 * A file-valued concept, structure field or input slot may declare
 * `file_formats`, the formats a file at that site may be, each named by a
 * token of the standard's table. The input-form and output-form descriptors
 * carry a site's effective list on its `document`, `image` or `audio` node
 * (`./input_form.ts`), and a consumer maps each token to the media types the
 * standard gives it, such as a file picker narrowing what it offers to those
 * it can also take. This module is that table, for a consumer to read rather
 * than restate.
 *
 * The set is closed: "nothing else is a format token", so a token outside it
 * is version drift, the same policy as `CONTRACT_FORMATS`. A token names a
 * file format, a container, never a codec: an `ogg` is an Ogg file whether it
 * holds Opus or Vorbis, and `audio/opus` or `audio/vorbis` name no format.
 *
 * Which tokens a site takes follows the native its concept's refinement chain
 * reaches: an image-valued site takes image formats, an audio-valued site
 * audio formats, and a document-valued site document and image formats, since
 * a document often arrives as a picture of its pages. Runtime values because a
 * union is erased at build, the same shape as `FIELD_KINDS`.
 */

/** The document formats, in the table's order. */
export const DOCUMENT_FILE_FORMATS = [
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "csv",
  "txt",
  "md",
  "html",
] as const;

/** One of `DOCUMENT_FILE_FORMATS`. */
export type DocumentFileFormat = (typeof DOCUMENT_FILE_FORMATS)[number];

/** The image formats, in the table's order. */
export const IMAGE_FILE_FORMATS = ["png", "jpeg", "webp", "gif", "svg"] as const;

/** One of `IMAGE_FILE_FORMATS`. */
export type ImageFileFormat = (typeof IMAGE_FILE_FORMATS)[number];

/** The audio formats, in the table's order. */
export const AUDIO_FILE_FORMATS = ["mp3", "wav", "m4a", "ogg"] as const;

/** One of `AUDIO_FILE_FORMATS`. */
export type AudioFileFormat = (typeof AUDIO_FILE_FORMATS)[number];

/** Every format token this version defines, in the table's order: documents, then images, then audio. */
export const FILE_FORMATS = [
  ...DOCUMENT_FILE_FORMATS,
  ...IMAGE_FILE_FORMATS,
  ...AUDIO_FILE_FORMATS,
] as const;

/** One of `FILE_FORMATS`. */
export type FileFormat = (typeof FILE_FORMATS)[number];

/**
 * The classes of file a token belongs to, and of file-valued site: a site is
 * document-valued, image-valued or audio-valued by the native
 * (`native.Document`, `native.Image`, `native.Audio`) its concept's refinement
 * chain reaches, which is also the `kind` of its descriptor node.
 */
export const FILE_CLASSES = ["document", "image", "audio"] as const;

/** One of `FILE_CLASSES`. */
export type FileClass = (typeof FILE_CLASSES)[number];

/** The class each token belongs to. */
export const FILE_FORMAT_CLASSES: Readonly<Record<FileFormat, FileClass>> = {
  pdf: "document",
  docx: "document",
  xlsx: "document",
  pptx: "document",
  csv: "document",
  txt: "document",
  md: "document",
  html: "document",
  png: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  svg: "image",
  mp3: "audio",
  wav: "audio",
  m4a: "audio",
  ogg: "audio",
};

/**
 * The classes of token a site of each class takes: an image-valued site image
 * formats only, an audio-valued site audio formats only, and a document-valued
 * site document formats and image formats.
 */
export const FILE_CLASS_TAKES: Readonly<Record<FileClass, readonly FileClass[]>> = {
  document: ["document", "image"],
  image: ["image"],
  audio: ["audio"],
};

/**
 * The media types a file in each format carries, lowercase. The first is the
 * one a producer writes in a value's `mime_type`; the others are names in
 * common use for the same format, which a runtime reading a value accepts as
 * that format. `application/ogg` names an Ogg file of any content, read as an
 * `ogg` recording since only an audio-valued site takes `ogg`.
 */
export const FILE_FORMAT_MEDIA_TYPES: Readonly<Record<FileFormat, readonly [string, ...string[]]>> =
  {
    pdf: ["application/pdf"],
    docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    csv: ["text/csv"],
    txt: ["text/plain"],
    md: ["text/markdown"],
    html: ["text/html"],
    png: ["image/png"],
    jpeg: ["image/jpeg", "image/jpg"],
    webp: ["image/webp"],
    gif: ["image/gif"],
    svg: ["image/svg+xml"],
    mp3: ["audio/mpeg", "audio/mp3"],
    wav: ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
    m4a: ["audio/mp4", "audio/x-m4a", "audio/m4a"],
    ogg: ["audio/ogg", "application/ogg"],
  };

/**
 * The media type that says only that a file is bytes. It names no format: a
 * file carrying it, or carrying no media type, is of unknown type, whose check
 * against a site's formats waits until its bytes are read.
 */
export const UNKNOWN_MEDIA_TYPE = "application/octet-stream";

const FORMAT_BY_MEDIA_TYPE: ReadonlyMap<string, FileFormat> = new Map(
  FILE_FORMATS.flatMap((format) =>
    FILE_FORMAT_MEDIA_TYPES[format].map((mediaType) => [mediaType, format] as const),
  ),
);

/** Whether `token` is a format token this version defines; tokens are compared exactly. */
export function isFileFormat(token: string): token is FileFormat {
  return (FILE_FORMATS as readonly string[]).includes(token);
}

/**
 * The format a media type names, or `undefined` when it names none. A media
 * type is compared by its type and subtype, ignoring letter case and any
 * parameter, so `Application/PDF` is a `pdf` and `text/csv; charset=utf-8` a
 * `csv`. `application/octet-stream`, a codec such as `audio/opus`, and an
 * empty or absent type name no format: a file carrying one is of unknown type,
 * whose check the standard defers to when the file's bytes are read.
 */
export function fileFormatOfMediaType(
  mediaType: string | null | undefined,
): FileFormat | undefined {
  if (mediaType === null || mediaType === undefined) return undefined;
  const essence = mediaType.split(";", 1)[0]!.trim().toLowerCase();
  return FORMAT_BY_MEDIA_TYPE.get(essence);
}

/**
 * Whether a site of the class `fileClass` takes the token `token`: `pdf` on a
 * document-valued site, `png` on a document-valued or an image-valued one,
 * `mp3` on an audio-valued one only. A token this version does not define is
 * taken nowhere.
 */
export function fileClassTakesFormat(token: string, fileClass: FileClass): boolean {
  return isFileFormat(token) && FILE_CLASS_TAKES[fileClass].includes(FILE_FORMAT_CLASSES[token]);
}
