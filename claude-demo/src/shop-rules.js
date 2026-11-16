export const FACILITIES = {
  cafe: {name:'咖啡角', effect:'顾客耐心', unit:' 秒', levels:[
    {cost:100,tier:0,value:10}, {cost:210,tier:1,value:15}, {cost:390,tier:2,value:20},
  ]},
  pump: {name:'中央供水', effect:'冲洗力度', unit:'%', levels:[
    {cost:180,tier:0,value:12}, {cost:320,tier:1,value:24}, {cost:520,tier:2,value:36},
  ]},
  workshop: {name:'设备工坊', effect:'磨损减免', unit:'%', levels:[
    {cost:140,tier:0,value:15}, {cost:270,tier:1,value:25}, {cost:460,tier:2,value:35},
  ]},
  lounge: {name:'员工休息室', effect:'休息恢复速度', unit:'%', levels:[
    {cost:120,tier:0,value:15}, {cost:250,tier:1,value:25}, {cost:420,tier:2,value:40},
  ]},
};

export function facilityLevel(save,id){
  const legacy=id==='cafe'?Number(!!save.cafe):id==='pump'?save.pumpLevel:0;
  const raw=save.facilities?.[id]??legacy;
  return Number.isInteger(raw)?Math.max(0,Math.min(FACILITIES[id].levels.length,raw)):0;
}

export function facilityValue(id,level){
  return FACILITIES[id].levels[level-1]?.value||0;
}

export const MAINTENANCE = {
  wearPerOrder:.028, maxWear:.36, due:.15, critical:.28, cost:12, seconds:4,
};
