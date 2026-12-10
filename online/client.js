(function (root) {
  function serverUrl(location){
    return location.protocol==='file:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      ? 'http://localhost:8787' : 'https://skybound-duel-online.pitagoramin-shizuoka.workers.dev';
  }

  function createClient(baseUrl,callbacks){
    const base=new URL(baseUrl);
    let socket=null,closed=false;
    async function connect(create,code){
      try{
        if(create){
          callbacks.onStatus('対戦部屋を作成しています…');
          const response=await fetch(base.origin+'/api/rooms',{method:'POST'});
          if(!response.ok)throw new Error('部屋を作成できませんでした。');
          const result=await response.json();
          if(!/^[A-Z2-9]{8}$/.test(result.code))throw new Error('サーバーから不正な部屋コードを受信しました。');
          code=result.code;
        }
        if(closed)return;
        callbacks.onCode(code);
        callbacks.onStatus('部屋 '+code+' に接続しています…');
        const socketUrl=new URL('/ws/'+code,base.origin);
        socketUrl.protocol=base.protocol==='https:'?'wss:':'ws:';
        socket=new WebSocket(socketUrl);
        socket.addEventListener('message',event=>{
          let message;
          try{message=JSON.parse(event.data)}catch{callbacks.onStatus('サーバーから不正な応答を受信しました。');return}
          if(!closed)callbacks.onMessage(message);
        });
        socket.addEventListener('error',()=>{if(!closed)callbacks.onStatus('接続に失敗しました。部屋コードと通信環境を確認してください。')});
        socket.addEventListener('close',()=>{if(!closed)callbacks.onClose()});
      }catch(error){
        if(!closed)callbacks.onFailure(error);
      }
    }
    function send(message){if(!socket||socket.readyState!==WebSocket.OPEN)return false;socket.send(JSON.stringify(message));return true}
    function close(){closed=true;socket?.close()}
    return {connect,send,close};
  }
  root.SkyboundOnline={serverUrl,createClient};
})(globalThis);
