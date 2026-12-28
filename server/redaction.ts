import sharp from "sharp";

// The privacy renderer writes opaque neutral gray into lossless RGB images.
// This measures visible area, not whether the specific defect is visible.
export async function insufficientView(paths: string[]) {
  for (const path of paths) {
    const {data:pixels,info:{width,height}} = await sharp(path, { limitInputPixels: 24000000 })
      .removeAlpha()
      .toColourspace("srgb")
      .raw()
      .toBuffer({resolveWithObject:true});
    let covered = 0, central=0,hidden=0;
    for (let i = 0; i < pixels.length; i += 3) {
      const mask=pixels[i]===92&&pixels[i+1]===92&&pixels[i+2]===92;
      if(mask)covered++;
      const x=(i/3)%width,y=Math.floor(i/3/width);
      if(x>=width/3&&x<width*2/3&&y>=height/3&&y<height*2/3){
        central++;
        if(mask)hidden++;
      }
    }
    if (covered * 3 >= pixels.length * 0.6 || (central>0&&hidden/central>=.60)) return true;
  }
  return false;
}
export const obscured =
  "Privacy masks obscure at least 60% of the view or its central region. Request a clearer photo.";
