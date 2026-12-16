import edge_tts, asyncio, json, pathlib
async def generate():
    packs=json.load(open('lines.json',encoding='utf8'))
    tasks=[]
    for pack,voice in zip(packs,['hi-IN-MadhurNeural','pa-IN-VaaniNeural','en-IN-NeerjaNeural','hi-IN-SwaraNeural']):
        for i,line in enumerate(packs[pack]):
            path=pathlib.Path(f'public/audio/{pack}{i}.mp3')
            if path.exists() and path.stat().st_size>500: continue
            if pack=='Hinglish': line=['बॉस, पानी ब्रेक!','मीटिंग बाद में, पानी पहले!','एक सिप तो बनता है!'][i]
            if pack=='Punjabi': voice,line='hi-IN-MadhurNeural',['पाणी पी लो जी!','चलो जी, पाणी दा वेला!','इक्क गिलास होर हो जावे?'][i]
            tasks.append(render(path,line,voice))
    await asyncio.gather(*tasks)
async def render(path,line,voice):
    for attempt in range(3):
        try:
            await asyncio.wait_for(edge_tts.Communicate(line,voice,pitch='+9Hz').save(str(path)),30)
            return
        except Exception as e: print(path,e)
    path.unlink(missing_ok=True)
asyncio.run(generate())


