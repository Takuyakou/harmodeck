import { describe, expect, it } from "vitest";
import { assetExtension, canOpenAssetPath } from "./assetSecurity";

describe("asset security", () => {
  it("allows music project and audio assets", () => {
    expect(canOpenAssetPath("C:\\Loops\\track.flp")).toBe(true);
    expect(canOpenAssetPath("C:/Loops/render.WAV")).toBe(true);
    expect(canOpenAssetPath("C:/Loops/export.zip")).toBe(true);
  });

  it("blocks executable file extensions", () => {
    expect(canOpenAssetPath("C:\\Tools\\setup.exe")).toBe(false);
    expect(canOpenAssetPath("C:\\Tools\\danger.bat")).toBe(false);
  });

  it("extracts extensions case-insensitively", () => {
    expect(assetExtension("C:/Music/Idea.MP3")).toBe(".mp3");
  });

  it("refuses URLs, UNC paths, traversal, alternate streams and padding", () => {
    expect(canOpenAssetPath("https://example.test/loops/a.mid")).toBe(false);
    expect(canOpenAssetPath("file:///C:/Loops/a.mid")).toBe(false);
    expect(canOpenAssetPath("//server/share/a.mid")).toBe(false);
    expect(canOpenAssetPath("\\\\server\\share\\a.mid")).toBe(false);
    expect(canOpenAssetPath("C:/Loops/../secret/a.mid")).toBe(false);
    expect(canOpenAssetPath("C:\\Loops\\..\\secret\\a.mid")).toBe(false);
    expect(canOpenAssetPath("C:/Loops/a.exe:stream.mid")).toBe(false);
    expect(canOpenAssetPath("C:Loops/a.mid")).toBe(false);
    expect(canOpenAssetPath("  C:/Loops/a.mid")).toBe(false);
    expect(canOpenAssetPath("C:/Loops/a.mid  ")).toBe(false);
    expect(canOpenAssetPath("C:/Loops/a\u0000.mid")).toBe(false);
    expect(canOpenAssetPath("C:/Loops/a.mid\n")).toBe(false);
  });

  it("still opens the plain drive paths", () => {
    expect(canOpenAssetPath("C:\\Users\\me\\Music\\Idea.mid")).toBe(true);
    expect(canOpenAssetPath("D:/Samples/kick.wav")).toBe(true);
  });
});
