import asyncio
from unittest.mock import AsyncMock
import pytest
from fastapi.testclient import TestClient
import grounded
import main
from sources import filter_answers

DATA = dict(focus='复利', context='复利是利息也继续计息。', query='金融 复利', mode='plain')
SOURCE = dict(title='复利', url='https://www.zhihu.com/answer/123', summary='利息计入本金继续计息。')
ANSWER = dict(plain='利滚利', contextual='利息也计息', example='第一年的利息次年也计息')


def test_search_retains_bounded_plain_summary():
    result = filter_answers([dict(ContentType='Answer',Title='复利',Url=SOURCE['url'],ContentText='<em>利息</em>&amp;本金'+'字'*2000)])
    assert result[0]['summary'].startswith('利息&本金')
    assert len(result[0]['summary']) == 1600


@pytest.mark.parametrize('ids, status', [(['1'],'ok'),(['99'],'error'),('1','error'),([True],'error')])
def test_citations_only_resolve_to_server_search(monkeypatch,ids,status):
    lookup=AsyncMock(return_value=dict(status='ok',sources=[SOURCE]))
    model=AsyncMock(return_value={**ANSWER,'citationIds':ids})
    monkeypatch.setattr(grounded,'cached_search',lookup)
    monkeypatch.setattr(grounded,'chat',model)
    result=asyncio.run(grounded.grounded_explain(DATA))
    assert result['status']==status
    lookup.assert_awaited_once_with('金融 复利')
    assert model.call_args.args[1]['references'][0]['summary']==SOURCE['summary']
    if status=='ok':
        assert result['sources']==[dict(id='1',**SOURCE)]
        assert result['grounding']=='zhihu'


@pytest.mark.parametrize('search', [dict(status='empty',sources=[]),dict(status='limited',sources=[]),dict(status='ok',sources=[dict(title='No summary',url=SOURCE['url'])])])
def test_missing_sources_never_claim_zhihu_grounding(monkeypatch,search):
    monkeypatch.setattr(grounded,'cached_search',AsyncMock(return_value=search))
    monkeypatch.setattr(grounded,'explain',AsyncMock(return_value=dict(status='ok',**ANSWER)))
    result=asyncio.run(grounded.grounded_explain(DATA))
    assert result['grounding']=='unavailable' and result['sources']==[]


def test_unrelated_summaries_use_fresh_ungrounded_answer(monkeypatch):
    monkeypatch.setattr(grounded,'cached_search',AsyncMock(return_value=dict(status='ok',sources=[SOURCE])))
    monkeypatch.setattr(grounded,'chat',AsyncMock(return_value=dict(**ANSWER,citationIds=[])))
    fallback=AsyncMock(return_value=dict(status='ok',**ANSWER))
    monkeypatch.setattr(grounded,'explain',fallback)
    result=asyncio.run(grounded.grounded_explain(DATA))
    assert result['grounding']=='unrelated' and not result['sources']
    assert 'references' not in fallback.call_args.args[0]


def test_endpoint_rejects_client_evidence_and_invalid_context(monkeypatch):
    main.windows.clear()
    mock=AsyncMock(return_value=dict(status='ok',**ANSWER))
    monkeypatch.setattr(main,'grounded_explain',mock)
    with TestClient(main.app) as client:
        assert client.post('/api/grounded-explain',json=DATA).status_code==200
        for extra in [dict(context='别的文章'),dict(query='12345678901'),dict(sources=[SOURCE]),dict(mode='other')]:
            assert client.post('/api/grounded-explain',json={**DATA,**extra}).status_code==400
    assert mock.await_count==1
