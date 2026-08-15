from pathlib import Path
import struct

src = Path('assets/audio/funk-mi-camino-test.mp3')
out = Path('assets/images/funk-mi-camino-cover.jpg')
data = src.read_bytes()

def syncsafe(b):
    return ((b[0] & 0x7f) << 21) | ((b[1] & 0x7f) << 14) | ((b[2] & 0x7f) << 7) | (b[3] & 0x7f)

if data[:3] != b'ID3':
    raise SystemExit('MP3 sem tag ID3 no início')
version = data[3]
tag_size = syncsafe(data[6:10])
end = min(len(data), 10 + tag_size)
offset = 10
while offset + (6 if version == 2 else 10) <= end:
    header = 6 if version == 2 else 10
    frame_id = data[offset:offset + (3 if version == 2 else 4)]
    if not frame_id.strip(b'\x00 '):
        break
    if version == 2:
        size = int.from_bytes(data[offset+3:offset+6], 'big')
    elif version == 4:
        size = syncsafe(data[offset+4:offset+8])
    else:
        size = int.from_bytes(data[offset+4:offset+8], 'big')
    payload = data[offset + header: offset + header + size]
    if frame_id in (b'APIC', b'PIC'):
        starts = [(payload.find(b'\xff\xd8\xff'), 'jpg'), (payload.find(b'\x89PNG\r\n\x1a\n'), 'png')]
        starts = [(pos, ext) for pos, ext in starts if pos >= 0]
        if starts:
            pos, ext = min(starts)
            out = out.with_suffix('.' + ext)
            out.write_bytes(payload[pos:])
            print(out, len(payload[pos:]))
            break
    offset += header + size
else:
    raise SystemExit('Frame APIC/PIC não encontrado')
