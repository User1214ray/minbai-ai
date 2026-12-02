// Entries are editorial notes. A sense needs local evidence before it can be marked.
const senses = [
  ['缓存命中', /浏览器|副本|请求|内存|访问/, '要用的内容恰好已经存好，可以直接取用。', '这里说的是能复用已保存的内容，因此省去一次重新获取的工作。', '再次打开同一张封面图时，浏览器直接使用本地副本。', '浏览器 缓存命中'],
  ['缓存', /浏览器|网页|副本|数据|文件|访问|内存/, '把一份内容暂时放在更容易取用的地方。', '文中的缓存保留一份可重复使用的内容；下次需要时，可以先检查这份内容是否仍可用。', '页面上的标志没有更新时，可以复用上次下载的图片。', '计算机 缓存'],
  ['利率', /本金|借款|账户|利息|存款|贷款/, '一段时间内，利息占本金的比例。', '理解这里的利息时，要把本金、对应的时间和利率放在一起看。', '年利率为 5% 时，100 元本金按单利计算一年的利息为 5 元。', '金融 利率'],
  ['复利', /计息|本金|利息|账户/, '每轮结算后，已产生的利息也会参与下一轮计息。', '这里下一期的计息基数包括之前积下的利息。', '一笔存款按年复利结算，第一年的利息留在账户里，第二年会一起计息。', '金融 复利'],
  ['生态系统', /环境|生物|植物|昆虫|池塘|动物/, '一群生物和它们相互作用的环境所组成的整体。', '阅读这段时，要同时看生物之间的联系，以及水、光等环境条件。', '池塘里的水草、小鱼和微生物，都和水及阳光发生联系。', '生态学 生态系统'],
  ['食物网', /捕食|取食|生物|昆虫|鱼|鸟/, '多条相互连接的食物链，记录生物之间谁吃谁。', '一个物种可能既吃几种生物，也被多种生物捕食，这些关系会交织起来。', '蛙和鱼都可能吃昆虫，鸟又可能捕食鱼或蛙。', '生态学 食物网'],
  ['杠杆', /支点|力臂|撬动/, '能绕着支点转动、用来传递力的物体。', '这里要比较施力处和受力处到支点的距离。', '用撬棍搬动石头时，支撑撬棍的位置就是支点。', '物理 杠杆'],
  ['杠杆', /借款|负债|融资|自有资金/, '用借来的资金扩大可以投入的金额。', '这里借款放大了资金规模，也让收益或亏损相对于自有资金变得更大。', '自有 100 元再借 100 元，就有 200 元可投入，借来的 100 元仍需归还。', '金融 杠杆'],
  ['边际成本', /产量|成本|生产|增加/, '多生产或提供一个单位所增加的成本。', '可以比较额外提供一份之前和之后的总成本。', '一家面包店多烤一个面包，需要多花一些面粉和电费。', '经济学 边际成本'],
  ['光合作用', /光|植物|叶片|二氧化碳/, '植物等生物利用光的能量合成有机物的过程。', '这里需要关注光提供的能量，以及生物用它合成什么。', '菜苗在有光时，可以利用二氧化碳和水合成糖。', '生物学 光合作用'],
];

function candidatesIn(line) {
  const candidates = [];
  for (const [term, evidence, plain, contextual, example, query] of senses) {
    const index = line.indexOf(term);
    if (index < 0) continue;
    const context = line.slice(Math.max(0, index - 150), index + term.length + 150);
    if (evidence.test(context)) candidates.push({term, index, plain, contextual, example, query, source:'本地编辑释义'});
  }
  const definition = /(?:^|[。！？]\s*)[“「]?([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z -]{1,11})[”」]?(?:是指|指的是)([^。！？]{3,130})/gu;
  for (const match of line.matchAll(definition)) {
    const term = match[1].trim();
    if (!term) continue;
    const example = line.slice(match.index + match[0].length).match(/^[。！？]\s*(?:例如|比如)[，：]?([^。！？]{2,120}[。！？]?)/u);
    const index = match.index + match[0].indexOf(term);
    const contextual = '作者在这里给出了这个词的含义。读后文时，可以把它换成这句原文定义。';
    candidates.push({term, index, plain:match[2].trim(), contextual, example:example?.[1] || '',
      query:term, source:'原文定义'});
  }
  return candidates.sort((a,b) => a.index - b.index || b.term.length - a.term.length);
}

export function annotateArticle(text) {
  const seen = new Set();
  let number = 0;
  return text.split(/(\r\n|[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029])/u).filter(Boolean).map(line => {
    const paragraph = {number:line.trim() ? ++number : 0, parts:[{text:line}]};
    if (!paragraph.number || seen.size >= 12) return paragraph;
    const candidates = candidatesIn(line);
    const eligible = candidates.filter(candidate => !candidates.some(other =>
      (other.term === candidate.term && other.query !== candidate.query)
      || (other.term.length > candidate.term.length && other.index <= candidate.index
        && other.index + other.term.length >= candidate.index + candidate.term.length)));
    const selected = eligible.find(candidate => !seen.has(candidate.query));
    if (!selected) return paragraph;
    seen.add(selected.query);
    const {index, term} = selected;
    const prefix = line.slice(0,index).match(/[^。！？!?]*$/u)[0];
    const suffix = line.slice(index+term.length).match(/^[^。！？!?]*[。！？!?]?/u)[0];
    selected.quote = (Array.from(prefix).slice(-48).join('') + term + Array.from(suffix).slice(0,48).join('')).trim();
    paragraph.parts = [{text:line.slice(0,index)}, {text:term, concept:selected}, {text:line.slice(index+term.length)}];
    return paragraph;
  });
}
