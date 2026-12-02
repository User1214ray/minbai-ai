export const BRUSH_COLORS = [
  ['#ee3454','红色'],['#1772f6','蓝色'],['#008766','绿色'],['#b455ce','紫色'],
];
export const BRUSH_WIDTHS = [[3,'细'],[6,'中'],[10,'粗']];

export function rectangleStroke(bounds,{x,y,w,h},color,width) {
  const horizontal = bounds.right-bounds.left;
  const vertical = bounds.bottom-bounds.top;
  if (horizontal<8 || vertical<8) return null;
  const left = bounds.left+Math.min(x,100-w)*horizontal/100;
  const top = bounds.top+Math.min(y,100-h)*vertical/100;
  const right = left+w*horizontal/100;
  const bottom = top+h*vertical/100;
  return {color,width,points:[
    {x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom},{x:left,y:top},
  ]};
}

export function needsScreenTarget(question) {
  const text = question.trim().replace(/[\s，。？！；：、,.?!;:]/gu,'').replace(/[吗呢呀啊]$/u,'');
  return /^(?:请|麻烦)?(?:能不能|可以)?(?:给我|帮我|帮忙)?(?:解释一下|解释|看看|说说|讲讲|告诉我)?(?:这个|那个|这里|那里|这块|那块|这里面|这上面)(?:是什么意思|是啥意思|是啥|是什么|什么意思|怎么理解|咋理解|是干嘛的)?$/u.test(text);
}

export function inkBounds(strokes, visible, padding = 16) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    const radius = stroke.width/2+padding;
    for (const {x,y} of stroke.points) {
      left = Math.min(left,x-radius);
      right = Math.max(right,x+radius);
      top = Math.min(top,y-radius);
      bottom = Math.max(bottom,y+radius);
    }
  }
  left = Math.max(Math.ceil(visible.left),Math.floor(left));
  right = Math.min(Math.floor(visible.right),Math.ceil(right));
  top = Math.max(Math.ceil(visible.top),Math.floor(top));
  bottom = Math.min(Math.floor(visible.bottom),Math.ceil(bottom));
  if (right-left<1 || bottom-top<1) return null;
  return {left,top,width:right-left,height:bottom-top};
}

export async function captureInk(element, visible, strokes) {
  const rect = inkBounds(strokes,visible);
  if (!rect) return null;
  const bounds = element.getBoundingClientRect();
  const {default:html2canvas} = await import('html2canvas');
  const scale = Math.min(2,1280/Math.max(rect.width,rect.height));
  const canvas = await html2canvas(element,{
    x:rect.left-bounds.left,y:rect.top-bounds.top,width:rect.width,height:rect.height,scale,
    useCORS:false,allowTaint:false,logging:false,backgroundColor:'#fff',imageTimeout:3000,
  });
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale,0,0,scale,-rect.left*scale,-rect.top*scale);
  ctx.globalAlpha = .78;
  for (const {color,width,points} of strokes) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (points.length === 1) {
      ctx.arc(points[0].x,points[0].y,width/2,0,2*Math.PI);
      ctx.fill();
    } else {
      ctx.moveTo(points[0].x,points[0].y);
      for (const {x,y} of points.slice(1)) ctx.lineTo(x,y);
      ctx.stroke();
    }
  }
  return canvas.toDataURL('image/jpeg',.84);
}
