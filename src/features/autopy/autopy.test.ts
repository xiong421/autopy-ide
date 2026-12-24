import { describe, expect, it } from "vitest";
import {
  extractPythonErrorLine,
  findSmallestNodeAtPoint,
  formatBytes,
  parseSseChunk,
  type UiDumpNode,
} from "./client";

describe("AutoPy Studio client helpers", () => {
  it("parses chunked SSE log and done frames cleanly", () => {
    const chunk =
      ": keepalive\n\n" +
      'event: log\ndata: {"run_id":"r1","serial":"emu","seq":1,"ts_ms":10,"stream":"stdout","line":"hello"}\n\n' +
      'event: done\ndata: {"run_id":"r1","exit_code":0}\n\n' +
      "event: log\ndata: partial";
    const { events, rest } = parseSseChunk(chunk);
    expect(events).toHaveLength(2);
    expect(events[0]?.event).toBe("log");
    expect(events[1]?.event).toBe("done");
    expect(rest).toBe("event: log\ndata: partial");
  });

  it("extracts Python traceback line numbers with and without filename", () => {
    expect(extractPythonErrorLine('  File "main.py", line 42, in main')).toEqual({
      file: "main.py",
      line: 42,
    });
    expect(extractPythonErrorLine('  File "<apbc>", line 17')).toEqual({
      file: null,
      line: 17,
    });
    expect(extractPythonErrorLine("SyntaxError: invalid syntax (line 9)")).toEqual({
      file: null,
      line: 9,
    });
    expect(extractPythonErrorLine("[AutoPy] 正常输出")).toBeNull();
  });

  it("picks the smallest enclosing UI node at tap coordinates", () => {
    const mk = (index: number, depth: number, bounds: [number, number, number, number]): UiDumpNode => ({
      index,
      parent_index: index === 0 ? -1 : 0,
      depth,
      id: "",
      text: "",
      desc: "",
      class_name: "View",
      package_name: "com.demo",
      bounds,
      clickable: false,
      long_clickable: false,
      checkable: false,
      checked: false,
      scrollable: false,
      editable: false,
      enabled: true,
      visible: true,
      selected: false,
    });
    const nodes = [mk(0, 0, [0, 0, 1080, 1920]), mk(1, 1, [100, 200, 500, 400]), mk(2, 2, [150, 250, 300, 320])];
    expect(findSmallestNodeAtPoint(nodes, 200, 280)).toBe(2);
    expect(findSmallestNodeAtPoint(nodes, 450, 350)).toBe(1);
    expect(findSmallestNodeAtPoint(nodes, 50, 50)).toBe(0);
    expect(findSmallestNodeAtPoint(nodes, 2000, 2000)).toBeNull();
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(811 * 1024)).toBe("811.0 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.50 MB");
  });
});
