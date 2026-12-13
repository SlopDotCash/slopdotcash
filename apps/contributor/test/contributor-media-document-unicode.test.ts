// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody } from "../src/artifacts/media.ts";

function verdictFor(text: string) {
  const bytes = new TextEncoder().encode(text);
  return judgeBody(
    {
      status: 200,
      contentType: "text/markdown; charset=utf-8",
      contentLength: String(bytes.length),
      contentRange: undefined,
      bytes,
      ended: true,
    },
    { rowId: "domain-artifacts", expectedKind: "document", extension: ".md", fullContentLimit: undefined },
  );
}

describe("document evidence substance is not ASCII-only", () => {
  it.each([
    [
      "Korean",
      "검증 결과는 정상이며 모든 테스트가 통과했습니다. 증거 파일은 첨부했고 재현 절차와 실행 환경도 함께 기록했습니다. 화면 문구도 확인했습니다.",
    ],
    [
      "Chinese without spaces",
      "验证结果正常所有测试均已通过证据文件已经附上复现步骤和运行环境也一并记录在案界面文案同样逐项核对无误请查收确认谢谢",
    ],
    [
      "Russian",
      "Проверка завершена, все тесты пройдены, доказательства приложены к отчёту, а шаги воспроизведения и окружение записаны полностью.",
    ],
    [
      "Japanese of 111 UTF-8 bytes",
      "検証結果は正常で全てのテストが合格しました証拠は添付済みです再現手順も記録",
    ],
    [
      "Chinese of 108 UTF-8 bytes",
      "验证结果正常所有测试均已通过证据文件已经附上复现步骤和运行环境也一并记录",
    ],
    [
      "accented French",
      "Résumé vérifié : les résultats sont conformes aux attentes, les preuves sont jointes et la procédure de reproduction est décrite en détail.",
    ],
  ])("accepts a substantive %s document", (_name, text) => {
    expect(verdictFor(text).valid).toBe(true);
  });

  it.each([
    ["one repeated word", "evidence ".repeat(12)],
    ["one repeated dotted token", "example.com ".repeat(8)],
    ["one repeated CJK character", "증".repeat(80)],
    ["symbols only", "★☆✦✧ ".repeat(20)],
    ["a short non-ASCII note", "검증 완료했습니다."],
    ["one repeated hyphenated token", "a-b-c ".repeat(12)],
    ["one repeated URL token", "https://example.com/path ".repeat(4)],
    ["two repeated tokens, one hyphenated", "foo-bar baz ".repeat(10)],
    ["combining-mark padding", "a" + "\u0301".repeat(38) + " b c"],
    ["one repeated Chinese word", "验证".repeat(30)],
  ])("still refuses %s", (_name, text) => {
    expect(verdictFor(text).valid).toBe(false);
  });
});
