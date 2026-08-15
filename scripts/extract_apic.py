from pathlib import Path

source = Path("assets/audio/funk-mi-camino.mp3")
target = Path("assets/images/funk-mi-camino-cover.jpg")
data = source.read_bytes()
if data[:3] != b"ID3":
    raise SystemExit("Arquivo sem tag ID3v2")
version = data[3]
tag_size = ((data[6] & 0x7F) << 21) | ((data[7] & 0x7F) << 14) | ((data[8] & 0x7F) << 7) | (data[9] & 0x7F)
tag_end = min(len(data), 10 + tag_size)
offset = 10
while offset + (6 if version == 2 else 10) <= tag_end:
    if version == 2:
        frame_id = data[offset:offset + 3]
        if not frame_id.strip(b"\x00"):
            break
        frame_size = int.from_bytes(data[offset + 3:offset + 6], "big")
        header_size = 6
    else:
        frame_id = data[offset:offset + 4]
        if not frame_id.strip(b"\x00"):
            break
        raw_size = data[offset + 4:offset + 8]
        frame_size = int.from_bytes(raw_size, "big", signed=False) if version == 3 else ((raw_size[0] & 0x7F) << 21) | ((raw_size[1] & 0x7F) << 14) | ((raw_size[2] & 0x7F) << 7) | (raw_size[3] & 0x7F)
        header_size = 10
    frame_start = offset + header_size
    frame_end = min(tag_end, frame_start + frame_size)
    if frame_id == (b"PIC" if version == 2 else b"APIC"):
        payload = data[frame_start:frame_end]
        jpg = payload.find(b"\xff\xd8\xff")
        png = payload.find(b"\x89PNG\r\n\x1a\n")
        image_start = jpg if jpg >= 0 else png
        if image_start >= 0:
            target = target.with_suffix(".jpg" if jpg >= 0 else ".png")
            target.write_bytes(payload[image_start:])
            print(target, target.stat().st_size)
            break
    offset = frame_end
else:
    raise SystemExit("Capa APIC/PIC não encontrada")
