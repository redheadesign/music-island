from pathlib import Path
import io, json, statistics, sys
from PIL import Image, ImageChops, ImageCms, ImageStat

output, source = map(Path, sys.argv[1:])
def srgb(image):
    if image.info.get('icc_profile'):
        try:
            return ImageCms.profileToProfile(image.convert('RGB'), ImageCms.ImageCmsProfile(io.BytesIO(image.info['icc_profile'])), ImageCms.createProfile('sRGB'), outputMode='RGB')
        except ImageCms.PyCMSError:
            pass
    return image.convert('RGB')

baseline = srgb(Image.open(source))
result = {}
for label in ['bare','clear','clear-nested','regular','regular-nested']:
    meta = json.loads((output/'native'/f'{label}.json').read_text())
    assert meta['active'] and meta['key'] and not meta['reduceTransparency'], meta
    image = Image.open(output/'native'/f'{label}.png')
    box = meta['box']
    assert box[0]>=0 and box[1]>=0 and box[2]<=image.width and box[3]<=image.height, (box,image.size)
    frame = srgb(image).crop(tuple(box)).resize((960,540),Image.Resampling.NEAREST)
    frame.save(output/f'{label}.png')
    if label == 'bare': bare = frame
    def mae(a,b):
        return round(statistics.mean(ImageStat.Stat(ImageChops.difference(a,b)).mean),3)
    interior = (264,107,696,207)
    result[label] = {'backgroundOutsideMAE':mae(frame.crop((60,365,905,506)),bare.crop((60,365,905,506))),
                     'interiorRGBStd': [round(x,2) for x in ImageStat.Stat(frame.crop(interior)).stddev],
                     'interiorMAEvsBare':mae(frame.crop(interior),bare.crop(interior))}
result['sourceToSimulatorBareMAE'] = mae(baseline,bare)
print(json.dumps(result,indent=2))
(output/'comparison.json').write_text(json.dumps(result,indent=2))
