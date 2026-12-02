/*!
 * xlsx-lite.js —— 自研最小 XLSX 写出器（无第三方库）
 *
 * 支持：多工作表、列宽、合并单元格、冻结窗格、筛选、行高、
 * 单元格样式（字体/填充/边框/对齐/金额格式）。
 * 采用 ZIP 的「存储」模式（不压缩）+ inlineStr，WPS / Excel / Numbers 均可打开。
 */
(function () {
  "use strict";

  // 把字符串编码为 UTF-8 字节。
  const enc = (text) => new TextEncoder().encode(text);

  /* ---------- CRC32 ---------- */
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();

  // 计算 ZIP 文件条目所需的 CRC32 校验值。
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /* ---------- ZIP（store） ---------- */
  // 把日期转换为 ZIP 使用的时间或日期字段。
  function dosTime(date) {
    const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
    const day = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
    return { time, day };
  }

  // 把多个文件按无压缩 ZIP 结构打包，并生成中央目录与结束记录。
  function buildZip(files) {
    const chunks = [];
    const central = [];
    let offset = 0;
    const { time, day } = dosTime(new Date());

    files.forEach((file) => {
      const nameBytes = enc(file.name);
      const data = file.data instanceof Uint8Array ? file.data : enc(file.data);
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, time, true);
      lv.setUint16(12, day, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      chunks.push(local, data);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, day, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    });

    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const total = offset + centralSize + end.length;
    const out = new Uint8Array(total);
    let p = 0;
    chunks.concat(central).forEach((chunk) => {
      out.set(chunk, p);
      p += chunk.length;
    });
    out.set(end, p);
    return out;
  }

  /* ---------- XML 工具 ---------- */
  // 转义动态文本，避免其被当作 HTML 解释。
  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

  // 把从零开始的列序号转换为 Excel 列名。
  function colName(index) {
    let n = index + 1;
    let name = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      name = String.fromCharCode(65 + r) + name;
      n = Math.floor((n - 1) / 26);
    }
    return name;
  }

  /* ---------- 样式 ----------
   * 0 默认
   * 1 标题（16pt 加粗，主题色，居中）
   * 2 副标题（10pt 灰色，居中）
   * 3 表头（白字加粗，红底，细边框，居中）
   * 4 正文-居中（细边框）
   * 5 正文-左对齐换行（细边框）
   * 6 金额（¥ #,##0.00，右对齐，细边框）
   * 7 合计（加粗主题色，浅底，右对齐，细边框）
   */
  // 生成 Excel 单元格字体样式 XML。
  const FONT = (size, bold, color) =>
    `<font><sz val="${size}"/>${bold ? "<b/>" : ""}<color rgb="${color}"/><name val="宋体"/><charset val="134"/></font>`;
  // 生成 Excel 单元格填充样式 XML。
  const FILL = (rgb) =>
    `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;

  // 主题化样式：accent / soft / paper / line 跟随红事或白事；索引 0-7 与旧版一致。
  // 生成工作簿共享样式表 XML。
  function stylesXml(theme = {}) {
    const accent = theme.accent || "FFA3261E";
    const soft = theme.soft || "FFFBE9E2";
    const paper = theme.paper || "FFFFF7F3";
    const lineColor = theme.line || "FFD9C7B8";
    const ink = theme.ink || "FF333333";
    const border = `<border><left style="thin"><color rgb="${lineColor}"/></left><right style="thin"><color rgb="${lineColor}"/></right><top style="thin"><color rgb="${lineColor}"/></top><bottom style="thin"><color rgb="${lineColor}"/></bottom><diagonal/></border>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;¥&quot;#,##0.00"/></numFmts>
<fonts count="8">
${FONT(11, false, ink)}
${FONT(16, true, accent)}
${FONT(10, false, "FF777777")}
${FONT(11, true, "FFFFFFFF")}
${FONT(11, true, accent)}
${FONT(10, false, ink)}
${FONT(28, true, accent)}
${FONT(13, false, accent)}
</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILL(soft)}${FILL(paper)}${FILL(accent)}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${border}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="16">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="5" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="常规" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  }

  /* ---------- 工作表 ---------- */
  // 把工作表行、列宽、合并单元格和筛选条件序列化为 Excel XML。
  function buildSheetXml(sheet) {
    const rows = sheet.rows || [];
    const widths = sheet.widths || [];
    const cols = widths.length
      ? `<cols>${widths
          .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
          .join("")}</cols>`
      : "";

    const body = rows
      .map((row, r) => {
        const cells = (row || [])
          .map((cell, c) => {
            const value = cell && typeof cell === "object" ? cell.v : cell;
            const style = cell && typeof cell === "object" && cell.s != null ? cell.s : 0;
            if (value === null || value === undefined || value === "") {
              return style ? `<c r="${colName(c)}${r + 1}" s="${style}"/>` : "";
            }
            const ref = `${colName(c)}${r + 1}`;
            if (typeof value === "number" && Number.isFinite(value)) {
              return `<c r="${ref}"${style ? ` s="${style}"` : ""}><v>${value}</v></c>`;
            }
            return `<c r="${ref}"${style ? ` s="${style}"` : ""} t="inlineStr"><is><t xml:space="preserve">${esc(
              value
            )}</t></is></c>`;
          })
          .join("");
        const height = sheet.rowHeights && sheet.rowHeights[r + 1];
        return `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells}</row>`;
      })
      .join("");

    const freeze = sheet.freeze
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freeze.ySplit}" topLeftCell="${sheet.freeze.topLeft}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${sheet.freeze.topLeft}" sqref="${sheet.freeze.topLeft}"/></sheetView></sheetViews>`
      : "";
    const merges =
      sheet.merges && sheet.merges.length
        ? `<mergeCells count="${sheet.merges.length}">${sheet.merges
            .map((ref) => `<mergeCell ref="${ref}"/>`)
            .join("")}</mergeCells>`
        : "";
    const filter = sheet.autoFilter ? `<autoFilter ref="${sheet.autoFilter}"/>` : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}<sheetFormatPr defaultRowHeight="18"/>${cols}<sheetData>${body}</sheetData>${merges}${filter}</worksheet>`;
  }

  /* ---------- 工作簿 ---------- */
  // 生成工作簿、工作表关系和命名空间声明，供 XLSX 打包使用。
  function buildWorkbook(sheets) {
    const list = Array.isArray(sheets) ? sheets : [sheets];
    const sheetTags = list
      .map(
        (s, i) =>
          `<sheet name="${esc(String(s.name || "Sheet" + (i + 1)).slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join("");
    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>`;

    const rels = list
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join("");
    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}<Relationship Id="rId${
      list.length + 1
    }" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

    const sheetOverrides = list
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join("");
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

    const files = [
      { name: "[Content_Types].xml", data: contentTypes },
      { name: "_rels/.rels", data: rootRels },
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: workbookRels },
      { name: "xl/styles.xml", data: stylesXml((list[0] && list[0].theme) || {}) },
    ];
    list.forEach((sheet, i) => {
      files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: buildSheetXml(sheet) });
    });
    return buildZip(files);
  }

  // 把字节数组包装为可下载文件。
  function downloadBytes(bytes, filename) {
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "礼金明细.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** 兼容旧接口：二维数组 → 单工作表 */
  // 触发浏览器下载生成的工作簿文件。
  function download(rows, filename, sheetName, widths) {
    downloadBytes(buildWorkbook([{ name: sheetName || "Sheet1", rows, widths }]), filename);
  }

  /** 新版接口：多工作表 + 样式 */
  // 生成并下载完整 Excel 工作簿。
  function downloadWorkbook(sheets, filename) {
    downloadBytes(buildWorkbook(sheets), filename);
  }

  globalThis.XlsxLite = { build: buildWorkbook, download, downloadWorkbook, _crc32: crc32 };
})(typeof window !== "undefined" ? window : globalThis);

// ESM 侧导出，避免格式化层静态连带这个导出模块。
export const XlsxLite = globalThis.XlsxLite;
