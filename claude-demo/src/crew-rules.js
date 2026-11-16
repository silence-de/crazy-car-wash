export const TRAINING_COSTS = [60,120,200];
export const RETURN_STAMINA = 78;

const STANDARD = {water:100,foam:100,scrape:100,marketing:0,drain:2.7,recovery:8};
const PROFILES = {
  duck: {...STANDARD,marketing:27},
  rabbit: {...STANDARD,water:95,foam:180,scrape:95,marketing:12,drain:3.1,recovery:10},
  dog: {...STANDARD,water:130,foam:80,scrape:125,marketing:8,drain:2.2,recovery:7},
};

export function trainingLevel(save,id){
  const raw=save.training?.[id];
  return Number.isInteger(raw)?Math.min(TRAINING_COSTS.length,Math.max(0,raw)):0;
}

export function crewStats(id,training=0,stars=1){
  const base=PROFILES[id]||STANDARD;
  const rank=stars-1;
  const work=(1+.12*training)*(1+.65*rank);
  return {
    water:base.water*work,
    foam:base.foam*work,
    scrape:base.scrape*work,
    marketing:base.marketing*(1+.15*training)*(1+.4*rank),
    drain:base.drain/((1+.12*training)*(1+.18*rank)),
    recovery:base.recovery*(1+.12*training)*(1+.18*rank),
  };
}

export function crewMetrics(stats,lounge=0){
  return [
    ['冲洗力度',Math.round(stats.water),'%'],
    ['泡沫软化',Math.round(stats.foam),'%'],
    ['刮除效率',Math.round(stats.scrape),'%'],
    ['招揽车流',Math.round(stats.marketing),'%'],
    ['连续作业',Math.round(100/stats.drain),'秒'],
    ['休息至返岗',Number((RETURN_STAMINA/(stats.recovery*(1+lounge/100))).toFixed(1)),'秒'],
  ];
}
