export function plateBounds(fighter,width,badgeWidth=0){
  const bottom=fighter.y-38;
  const nameTop=bottom-31;
  const half=Math.max(width,badgeWidth)/2;
  return {left:fighter.x-half,right:fighter.x+half,top:nameTop-(badgeWidth?18:0),nameTop,bottom};
}
