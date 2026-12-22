"""Read stored table values only. Never run macros, formulas or external links."""
import re
import sys
import zipfile
import xml.etree.ElementTree as ET


def xml(z, name):
    buf = z.read(name)
    if b'<!' in buf or b'\0' in buf:
        raise ValueError('unsupported XML')
    return ET.fromstring(buf)


def value(node):
    return ''.join(t.text or '' for t in node.iterfind('.//{*}t')).strip()


def tables(path):
    with zipfile.ZipFile(path) as z:
        if len(z.filelist) > 1024 or sum(f.file_size for f in z.filelist) > 16000000:
            raise ValueError('oversize archive')
        if path.lower().endswith('.docx'):
            for block in xml(z, 'word/document.xml').find('{*}body'):
                if block.tag.endswith('}p'):
                    yield value(block)
                elif block.tag.endswith('}tbl'):
                    for row in block.findall('{*}tr'):
                        yield '\t'.join(map(value, row.findall('{*}tc')))
            return
        strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            strings = [value(s) for s in xml(z, 'xl/sharedStrings.xml')]
        for name in sorted(z.namelist()):
            if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml', name):
                continue
            for row in xml(z, name).findall('.//{*}sheetData/{*}row'):
                cells = []
                for cell in row.findall('{*}c'):
                    # Sparse rows omit empty cells. Use addresses, never shift groups.
                    ref = re.fullmatch(r'([A-Z]{1,3})\d+', cell.get('r', ''))
                    if not ref:
                        raise ValueError('missing column address')
                    col = 0
                    for letter in ref[1]:
                        col = col * 26 + ord(letter) - 64
                    if col <= len(cells) or col > 512:
                        raise ValueError('unsupported column')
                    cells.extend([''] * (col - len(cells) - 1))
                    if cell.find('{*}f') is not None:
                        raise ValueError('formula needs review')
                    val = cell.findtext('{*}v') or ''
                    if cell.get('t') == 's':
                        val = strings[int(val)]
                    elif cell.get('t') == 'inlineStr':
                        val = value(cell)
                    cells.append(' '.join(val.split()))
                yield '\t'.join(cells)


if __name__ == '__main__':
    total = 0
    for line in tables(sys.argv[1]):
        total += len(line.encode()) + 1
        if total > 512000:
            raise ValueError('large table')
        if line.strip():
            print(line)