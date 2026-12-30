// Normalized ball coordinates. Scale is measured along the court at the
// players' depth, on a reference image rescaled to 480 px wide.
function estimateSpeeds(data,scale,aspect){
  if(!(scale>0 && Number.isFinite(scale) && aspect>0))throw Error('請填入有效比例')
  let count=0
  for(const row of data.rows){
    for(const [index,shot] of (row.shots||[]).entries()){
      if(shot.speed && shot.speedMethod!=='projected-segment')continue
      if(shot.speedMethod==='projected-segment'){
        delete shot.speed;delete shot.speedMethod;delete shot.speedWindow
      }
      const next=row.shots[index+1]?.time??row.end
      const pts=(row.ball||[]).filter(([t])=>t>=shot.time && t<next).slice(0,5)
      if(!pts.length || pts[0][0]-shot.time>.21)continue
      const [t,x,y]=pts[0]
      const side=Math.sign(pts[1]?.[1]-x)
      if((side>0 && x>.5)||(side<0 && x<.5))continue
      const steps=[]
      for(let i=1;i<pts.length;i++){
        const [a,b,c]=pts[i-1], [d,e,f]=pts[i]
        if(d-a>.055 || d<=a || Math.sign(e-b)!==side)break
        const speed=Math.hypot(e-b,(f-c)/aspect)*480/(d-a)
        if(steps.length && (speed>steps.at(-1)*1.6||speed<steps.at(-1)*.45))break
        steps.push(speed)
      }
      if(steps.length<3)continue
      const [end,u,v]=pts[steps.length]
      const speed=Math.round(3.6*480*Math.hypot(u-x,(v-y)/aspect)/(end-t)/scale)
      if(!speed)continue
      Object.assign(shot,{speed,speedMethod:'projected-segment',speedWindow:[t,end]})
      count++
    }
  }
  data.speedCalibration={pixelsPerMeterAt480:scale,aspect,method:'側拍連續 4–5 格的平面平均球速，未校正景深，非離拍初速'}
  return count
}
