"""A QR code for a short text (5.9.1: Pocket Deck's pairing link), as the standard makes one (ISO/IEC 18004): byte
mode, error correction level M, versions 1 to 10 (up to 213 bytes). Reed-Solomon over GF(256), the codewords
interleaved block by block, placed in the zig-zag, and the mask with the lowest penalty kept.

    matrix(text) -> rows of True (dark) / False (light), without the quiet zone
    svg(text)    -> an SVG of it, black on white with the quiet zone (scanners need the contrast)
"""
from __future__ import annotations

# Level M, per version: ([(blocks, data codewords each)], error correction codewords per block).
_M = {1: ([(1, 16)], 10), 2: ([(1, 28)], 16), 3: ([(1, 44)], 26), 4: ([(2, 32)], 18), 5: ([(2, 43)], 24),
      6: ([(4, 27)], 16), 7: ([(4, 31)], 18), 8: ([(2, 38), (2, 39)], 22), 9: ([(3, 36), (2, 37)], 22),
      10: ([(4, 43), (1, 44)], 26)}
_ALIGN = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42],
          9: [6, 26, 46], 10: [6, 28, 50]}
_LEVEL_M = 0b00

_EXP = [0] * 512
_LOG = [0] * 256
_value = 1
for _power in range(255):
    _EXP[_power] = _value
    _LOG[_value] = _power
    _value <<= 1
    if _value & 0x100:
        _value ^= 0x11D
for _power in range(255, 512):
    _EXP[_power] = _EXP[_power - 255]


def _mul(a, b):
    return 0 if a == 0 or b == 0 else _EXP[_LOG[a] + _LOG[b]]


def _generator(count):
    poly = [1]
    for power in range(count):
        following = [0] * (len(poly) + 1)
        for index, coefficient in enumerate(poly):
            following[index] ^= coefficient
            following[index + 1] ^= _mul(coefficient, _EXP[power])
        poly = following
    return poly


def rs_ecc(data, count):
    """The ``count`` Reed-Solomon error correction codewords for ``data``."""
    generator = _generator(count)
    remainder = list(data) + [0] * count
    for index in range(len(data)):
        factor = remainder[index]
        if factor:
            for offset in range(1, len(generator)):
                remainder[index + offset] ^= _mul(generator[offset], factor)
    return remainder[len(data):]


def format_bits(mask, level=_LEVEL_M):
    """The 15 format bits for a level and mask (BCH(15,5), then the standard's XOR)."""
    data = level << 3 | mask
    remainder = data
    for _ in range(10):
        remainder = (remainder << 1) ^ ((remainder >> 9) * 0x537)
    return (data << 10 | remainder) ^ 0x5412


def version_bits(version):
    """The 18 version bits (versions 7 and up; BCH(18,6))."""
    remainder = version
    for _ in range(12):
        remainder = (remainder << 1) ^ ((remainder >> 11) * 0x1F25)
    return version << 12 | remainder


def _capacity(version):
    groups, _ec = _M[version]
    return sum(blocks * size for blocks, size in groups)


def version_for(data):
    """The smallest version that holds ``data`` (bytes), or None."""
    for version in _M:
        count_bits = 8 if version < 10 else 16
        if 4 + count_bits + 8 * len(data) <= 8 * _capacity(version):
            return version
    return None


def _codewords(data, version):
    capacity = _capacity(version)
    bits = [0, 1, 0, 0]
    count_bits = 8 if version < 10 else 16
    bits += [(len(data) >> shift) & 1 for shift in range(count_bits - 1, -1, -1)]
    for byte in data:
        bits += [(byte >> shift) & 1 for shift in range(7, -1, -1)]
    bits += [0] * min(4, capacity * 8 - len(bits))
    bits += [0] * (-len(bits) % 8)
    words = [int("".join(map(str, bits[index:index + 8])), 2) for index in range(0, len(bits), 8)]
    pad = (0xEC, 0x11)
    while len(words) < capacity:
        words.append(pad[(len(words) - len(bits) // 8) % 2])
    groups, ec = _M[version]
    blocks, start = [], 0
    for count, size in groups:
        for _ in range(count):
            blocks.append(words[start:start + size])
            start += size
    eccs = [rs_ecc(block, ec) for block in blocks]
    out = [block[index] for index in range(max(map(len, blocks))) for block in blocks if index < len(block)]
    out += [ecc[index] for index in range(ec) for ecc in eccs]
    return out


_MASKS = (
    lambda r, c: (r + c) % 2 == 0,
    lambda r, c: r % 2 == 0,
    lambda r, c: c % 3 == 0,
    lambda r, c: (r + c) % 3 == 0,
    lambda r, c: (r // 2 + c // 3) % 2 == 0,
    lambda r, c: (r * c) % 2 + (r * c) % 3 == 0,
    lambda r, c: ((r * c) % 2 + (r * c) % 3) % 2 == 0,
    lambda r, c: ((r + c) % 2 + (r * c) % 3) % 2 == 0,
)


def _base(version):
    """The function patterns: (modules, which are function modules)."""
    size = 17 + 4 * version
    grid = [[False] * size for _ in range(size)]
    function = [[False] * size for _ in range(size)]

    def put(row, col, dark):
        grid[row][col] = dark
        function[row][col] = True

    for top, left in ((0, 0), (0, size - 7), (size - 7, 0)):
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                row, col = top + dr, left + dc
                if 0 <= row < size and 0 <= col < size:
                    ring = max(abs(dr - 3), abs(dc - 3))
                    put(row, col, ring in (0, 1, 3))
    for index in range(8, size - 8):
        put(6, index, index % 2 == 0)
        put(index, 6, index % 2 == 0)
    centres = _ALIGN[version]
    last = len(centres) - 1
    for i, row in enumerate(centres):
        for j, col in enumerate(centres):
            if (i, j) in ((0, 0), (0, last), (last, 0)):
                continue   # the corners the finder patterns hold (the rest may cross the timing lines)
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    put(row + dr, col + dc, max(abs(dr), abs(dc)) != 1)
    for index in range(9):     # the format bits' places, filled later
        function[8][index] = function[index][8] = True
    for index in range(8):
        function[8][size - 1 - index] = function[size - 1 - index][8] = True
    put(size - 8, 8, True)     # the dark module
    if version >= 7:
        bits = version_bits(version)
        for index in range(18):
            dark = bool(bits >> index & 1)
            a, b = size - 11 + index % 3, index // 3
            put(b, a, dark)
            put(a, b, dark)
    return grid, function


def _place(grid, function, codewords):
    size = len(grid)
    total = len(codewords) * 8
    index = 0
    right = size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vertical in range(size):
            for offset in range(2):
                col = right - offset
                upward = (right + 1) & 2 == 0
                row = size - 1 - vertical if upward else vertical
                if not function[row][col] and index < total:
                    grid[row][col] = bool(codewords[index >> 3] >> (7 - (index & 7)) & 1)
                    index += 1
        right -= 2


def _format(grid, mask):
    size = len(grid)
    bits = format_bits(mask)
    bit = lambda index: bool(bits >> index & 1)
    for index in range(6):
        grid[index][8] = bit(index)
    grid[7][8], grid[8][8], grid[8][7] = bit(6), bit(7), bit(8)
    for index in range(9, 15):
        grid[8][14 - index] = bit(index)
    for index in range(8):
        grid[8][size - 1 - index] = bit(index)
    for index in range(8, 15):
        grid[size - 15 + index][8] = bit(index)
    grid[size - 8][8] = True


def _penalty(grid):
    size = len(grid)
    score = 0
    lines = [list(row) for row in grid] + [[grid[row][col] for row in range(size)] for col in range(size)]
    for line in lines:
        run, last = 0, None
        for module in line:
            if module == last:
                run += 1
            else:
                if run >= 5:
                    score += 3 + run - 5
                run, last = 1, module
        if run >= 5:
            score += 3 + run - 5
        text = "".join("1" if module else "0" for module in line)
        score += 40 * (text.count("10111010000") + text.count("00001011101"))
    for row in range(size - 1):
        for col in range(size - 1):
            if grid[row][col] == grid[row][col + 1] == grid[row + 1][col] == grid[row + 1][col + 1]:
                score += 3
    dark = sum(map(sum, grid))
    total = size * size
    score += 10 * max(0, (abs(dark * 20 - total * 10) + total - 1) // total - 1)
    return score


def matrix(text):
    """The code's modules (True dark), without the quiet zone. Raises ValueError for text too long."""
    data = str(text).encode("utf-8")
    version = version_for(data)
    if version is None:
        raise ValueError("Too long for a QR code here")
    codewords = _codewords(data, version)
    best = None
    for mask, rule in enumerate(_MASKS):
        grid, function = _base(version)
        _place(grid, function, codewords)
        for row in range(len(grid)):
            for col in range(len(grid)):
                if not function[row][col] and rule(row, col):
                    grid[row][col] = not grid[row][col]
        _format(grid, mask)
        score = _penalty(grid)
        if best is None or score < best[0]:
            best = (score, grid)
    return best[1]


def svg(text, quiet=4):
    """The code as an SVG: black on white (a scanner needs the contrast, whatever the deck's theme)."""
    grid = matrix(text)
    size = len(grid) + 2 * quiet
    path = "".join(f"M{col + quiet} {row + quiet}h1v1h-1z" for row, line in enumerate(grid)
                   for col, dark in enumerate(line) if dark)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="crispEdges" '
            f'role="img" aria-label="QR code"><rect width="{size}" height="{size}" fill="#fff"/>'
            f'<path d="{path}" fill="#000"/></svg>')
