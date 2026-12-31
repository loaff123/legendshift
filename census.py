"""Optional cross-check against the historical Census table. Pass a saved HTML file."""
import sys
from pathlib import Path
import json
import html
import re
from decimal import Decimal

names="Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada New_Hampshire New_Jersey New_Mexico New_York North_Carolina North_Dakota Ohio Oklahoma Oregon Pennsylvania Rhode_Island South_Carolina South_Dakota Tennessee Texas Utah Vermont Virginia Washington West_Virginia Wisconsin Wyoming".replace('_','~').split()
codes="AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()

def verify(source):
    s = ' '.join(html.unescape(re.sub('<[^>]*>', ' ', source)).split())
    assert '2020 Census 2010 Census 2000 Census' in s
    pairs = re.findall(r'([A-Z][a-z]+(?: [A-Z][a-z]+)*) Resident Population [0-9 ,]+ Population Density ([0-9.,]+) ([0-9.,]+)', s)
    rows = []
    for name, code in zip(names, codes, strict=True):
        ((b, a),) = [(b, a) for state, b, a in pairs if state == name.replace('~', ' ')]
        def units(value):
            v = Decimal(value.replace(',', '')) * 10
            assert int(v) == v
            return int(v)
        rows.append([code, units(a), units(b)])
    assert len(rows) == 50 and rows == json.loads(Path('examples/census.json').read_text())['rows']
    print('Matched 100 density observations across 50 states')


if __name__ == '__main__':
    verify(Path(sys.argv[1]).read_text())
