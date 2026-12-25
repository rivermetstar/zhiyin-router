// An offline integration test using the official X Chat SDK. No OAuth, no real account, no network requests.
import assert from 'node:assert/strict'
import {createChat} from '@xdevplatform/chat-xdk-server'
const synthetic=(id)=>String(91000000+id)
const owner=await createChat()
const alice=await createChat()
const bob=await createChat()
const ownerKeys=owner.generateKeypairs().publicKey
const senderKeys=alice.generateKeypairs().publicKey
const peerKeys=bob.generateKeypairs().publicKey
const ownerId=synthetic(1)
const appId=synthetic(2)
const userId=synthetic(3)
const friendId=synthetic(4)
owner.setIdentity({userId:ownerId,clientAppId:appId,signingKeyVersion:'1'})
const app={
  ownerId,clientAppId:appId,publicKey:ownerKeys.publicKey,publicKeyVersion:'1',
  signingPublicKey:ownerKeys.signingPublicKey,identityPublicKeySignature:ownerKeys.identityPublicKeySignature
}
const keys=[
  {userId,identityPublicKey:senderKeys.publicKey,publicKeyVersion:'1',connectedApps:[app]},
  {userId:friendId,identityPublicKey:peerKeys.publicKey,publicKeyVersion:'1',connectedApps:[]},
]
owner.addPublicKeys({[userId]:[{...senderKeys,publicKeyVersion:'1',connectedApps:[app]}],
  [friendId]:[{...peerKeys,publicKeyVersion:'1',connectedApps:[]}]})
const prepared=owner.prepareConversationKeyChange({publicKeys:keys})
assert.equal(prepared.restConversationId,userId+'-'+friendId)
assert.ok(prepared.requestBody.connected_app_conversation_keys?.length)
const phrase='知音路由本地互操作性测试'
const payload=owner.encryptMessage({
  conversationId:prepared.conversationId,text:phrase,conversationKey:prepared.conversationKey,
  conversationKeyVersion:prepared.conversationKeyVersion,
})
assert.equal(payload.restConversationId,prepared.restConversationId)
assert.ok(payload.encodedMessageCreateEvent && payload.messageId && payload.encodedMessageEventSignature)
assert.ok(!JSON.stringify(payload.requestBody).includes(phrase))
assert.ok(!Object.hasOwn(prepared.requestBody,'conversationKey'))
console.log('PASS official X Chat XDK '+payload.xdkVersion+', synthetic connected-app 1:1, prepared signed draft. No network or send.')
