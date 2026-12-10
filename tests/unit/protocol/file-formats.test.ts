import { describe, expect, it } from "vitest";
import {
  AUDIO_FILE_FORMATS,
  DOCUMENT_FILE_FORMATS,
  FILE_CLASSES,
  FILE_CLASS_TAKES,
  FILE_FORMATS,
  FILE_FORMAT_CLASSES,
  FILE_FORMAT_MEDIA_TYPES,
  IMAGE_FILE_FORMATS,
  UNKNOWN_MEDIA_TYPE,
  fileClassTakesFormat,
  fileFormatOfMediaType,
  isFileFormat,
} from "../../../src/protocol/file_formats.js";
import { CORE_REGISTRY } from "../../../src/problems/registry.generated.js";

/**
 * The file-format token table MTHDS `11.2.0` pins ("File Formats" in
 * `mthds/docs/spec/mthds-format.md`), row for row, and the rules of which
 * tokens a site takes and how a media type is compared.
 */
describe("the file-format token table", () => {
  it("names the document, image and audio tokens in the table's order", () => {
    expect(DOCUMENT_FILE_FORMATS).toEqual([
      "pdf",
      "docx",
      "xlsx",
      "pptx",
      "csv",
      "txt",
      "md",
      "html",
    ]);
    expect(IMAGE_FILE_FORMATS).toEqual(["png", "jpeg", "webp", "gif", "svg"]);
    expect(AUDIO_FILE_FORMATS).toEqual(["mp3", "wav", "m4a", "ogg"]);
    expect(FILE_FORMATS).toEqual([
      ...DOCUMENT_FILE_FORMATS,
      ...IMAGE_FILE_FORMATS,
      ...AUDIO_FILE_FORMATS,
    ]);
  });

  it("gives every token its media types, the one a producer writes first", () => {
    expect(Object.keys(FILE_FORMAT_MEDIA_TYPES)).toEqual([...FILE_FORMATS]);
    expect(FILE_FORMAT_MEDIA_TYPES).toEqual({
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
    });
  });

  it("names no media type twice, so a media type reads as one format", () => {
    const all = FILE_FORMATS.flatMap((format) => FILE_FORMAT_MEDIA_TYPES[format]);
    expect(new Set(all).size).toBe(all.length);
    for (const mediaType of all) expect(mediaType).toBe(mediaType.toLowerCase());
  });

  it("puts every token in the class of its tuple", () => {
    expect(FILE_CLASSES).toEqual(["document", "image", "audio"]);
    expect(Object.keys(FILE_FORMAT_CLASSES)).toEqual([...FILE_FORMATS]);
    for (const format of DOCUMENT_FILE_FORMATS)
      expect(FILE_FORMAT_CLASSES[format]).toBe("document");
    for (const format of IMAGE_FILE_FORMATS) expect(FILE_FORMAT_CLASSES[format]).toBe("image");
    for (const format of AUDIO_FILE_FORMATS) expect(FILE_FORMAT_CLASSES[format]).toBe("audio");
  });

  it("compares tokens exactly, and nothing else is a token", () => {
    expect(isFileFormat("pdf")).toBe(true);
    expect(isFileFormat("PDF")).toBe(false);
    expect(isFileFormat("jpg")).toBe(false);
    expect(isFileFormat("opus")).toBe(false);
    expect(isFileFormat("application/pdf")).toBe(false);
  });
});

describe("which tokens a site takes", () => {
  it("takes image formats on an image site, audio formats on an audio site, both file kinds on a document site", () => {
    expect(FILE_CLASS_TAKES).toEqual({
      document: ["document", "image"],
      image: ["image"],
      audio: ["audio"],
    });
  });

  it("takes the spec's ClaimForm list on a document site", () => {
    // `[concept.ClaimForm]` refines Document with file_formats = ["pdf", "jpeg"].
    expect(fileClassTakesFormat("pdf", "document")).toBe(true);
    expect(fileClassTakesFormat("jpeg", "document")).toBe(true);
  });

  it("refuses the spec's own inapplicable examples: pdf on an image site, png on an audio site", () => {
    expect(fileClassTakesFormat("pdf", "image")).toBe(false);
    expect(fileClassTakesFormat("png", "audio")).toBe(false);
    expect(fileClassTakesFormat("mp3", "document")).toBe(false);
    expect(fileClassTakesFormat("ogg", "image")).toBe(false);
  });

  it("takes a token it does not define nowhere", () => {
    for (const fileClass of FILE_CLASSES)
      expect(fileClassTakesFormat("jpg", fileClass)).toBe(false);
  });

  it("refuses a misplaced token with the registry's inapplicable reason", () => {
    const reasons = CORE_REGISTRY["method.contract_fact_invalid"].params["reason"]?.values;
    expect(reasons).toContain("inapplicable");
    expect(reasons).toContain("malformed");
    expect(reasons).toContain("contradictory");
  });
});

describe("the format a media type names", () => {
  it("reads every media type of the table as its token", () => {
    for (const format of FILE_FORMATS) {
      for (const mediaType of FILE_FORMAT_MEDIA_TYPES[format]) {
        expect(fileFormatOfMediaType(mediaType)).toBe(format);
      }
    }
  });

  it("ignores letter case and parameters, as the spec's examples do", () => {
    expect(fileFormatOfMediaType("Application/PDF")).toBe("pdf");
    expect(fileFormatOfMediaType("text/csv; charset=utf-8")).toBe("csv");
    expect(fileFormatOfMediaType(" IMAGE/JPG ;q=1")).toBe("jpeg");
  });

  it("reads application/ogg as an ogg, whatever its content", () => {
    expect(fileFormatOfMediaType("application/ogg")).toBe("ogg");
  });

  it("names no format for an unknown type, a codec or an unlisted type", () => {
    expect(UNKNOWN_MEDIA_TYPE).toBe("application/octet-stream");
    expect(fileFormatOfMediaType(UNKNOWN_MEDIA_TYPE)).toBeUndefined();
    expect(fileFormatOfMediaType(undefined)).toBeUndefined();
    expect(fileFormatOfMediaType(null)).toBeUndefined();
    expect(fileFormatOfMediaType("")).toBeUndefined();
    expect(fileFormatOfMediaType("audio/opus")).toBeUndefined();
    expect(fileFormatOfMediaType("audio/vorbis")).toBeUndefined();
    expect(fileFormatOfMediaType("video/ogg")).toBeUndefined();
    expect(fileFormatOfMediaType("application/msword")).toBeUndefined();
  });
});
