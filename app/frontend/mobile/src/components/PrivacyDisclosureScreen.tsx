import React from 'react';
import { Text, View } from 'react-native';
import { styles } from '../appStyles';

type Disclosure = { title: string; information: string; purpose: string; scenario: string };

const collected: Disclosure[] = [
  { title: '手机号与验证码', information: '手机号；本次短信验证码', purpose: '创建账号、验证登录身份和账号安全', scenario: '你输入手机号并主动请求登录验证码时。验证码短时有效，不作为账号资料保存。' },
  { title: '账号资料', information: '账号 ID、注册时间；你主动绑定的邮箱地址', purpose: '识别账号、同步内容、邮箱绑定和账号联系', scenario: '登录后使用账号服务；邮箱仅在你主动绑定时处理。' },
  { title: '日程与待办', information: '标题、时间、备注、重复规则、提醒设置、跳过日期、待办标题和完成状态', purpose: '创建、展示、编辑、同步和删除日程及待办', scenario: '你主动创建或管理日程、待办时。' },
  { title: '地图地点', information: '你输入的搜索词，以及主动选择的地点名称、地址和坐标', purpose: '地图展示、地点搜索和保存日程地点', scenario: '你主动打开地图并搜索或选择地点时。应用不调用终端 GPS 定位。' },
  { title: '纪灵对话', information: '你发送的消息、会话历史、回答所需的相关日程/待办上下文、摘要和必要工具调用记录', purpose: '生成回答、提供历史会话和执行你明确要求的日程/待办操作', scenario: '你主动使用纪灵时；相关对话会发往阿里云百炼模型服务处理。' },
  { title: '可选实名认证', information: '真实姓名、身份证号码、认证订单及状态、认证设备环境信息；认证流程可能处理人脸图像/视频', purpose: '身份核验和防止冒用', scenario: '仅由年满18周岁的用户主动发起；未满18周岁用户无法使用该功能。' },
  { title: '服务运行与安全日志', information: '请求时间、网络地址、接口路径、错误和安全事件记录', purpose: '维持服务、排查故障和防止滥用', scenario: '使用网络服务时由服务器和网络设施产生。' },
];

const shared: Disclosure[] = [
  { title: '高德地图 JS API（北京高德图强科技有限公司）', information: '地图请求、搜索词、地图中心点，以及你选择的地点名称和坐标', purpose: '展示地图、搜索地点和地理编码', scenario: '仅在你主动使用地图或地点搜索时。' },
  { title: '阿里云短信服务（阿里云计算有限公司）', information: '手机号及发送验证码所需参数', purpose: '发送登录验证码', scenario: '仅在你主动请求短信验证码时。' },
  { title: '阿里云百炼（Model Studio）/通义千问', information: '你发送的对话、必要历史消息及相关日程/待办上下文', purpose: '生成纪灵回答和完成你明确要求的助手操作', scenario: '仅在你主动使用纪灵时。' },
  { title: '阿里云邮件推送（阿里云计算有限公司）', information: '邮箱地址和验证码邮件所需内容', purpose: '发送可选邮箱绑定验证码', scenario: '仅在你主动绑定邮箱并请求验证码时。' },
  { title: '阿里云智能核身（阿里云计算有限公司）', information: '姓名、身份证号码和认证所需的设备环境信息；认证过程中可能处理人脸图像/视频', purpose: '完成可选的实名认证和活体核验', scenario: '仅由年满18周岁的用户主动发起；未满18周岁用户无法使用该功能。' },
];

export function PrivacyDisclosureScreen({ kind }: { kind: 'collected' | 'shared' }) {
  const items = kind === 'collected' ? collected : shared;
  return (
    <View style={styles.disclosureContent}>
      <Text style={styles.disclosureIntro}>{kind === 'collected' ? '以下清单说明时纪流实际处理的个人信息种类、用途和使用场景。' : '以下清单说明时纪流在你主动使用相应功能时向第三方提供的信息。我们不出售个人信息。'}</Text>
      {items.map(item => (
        <View key={item.title} style={styles.disclosureCard}>
          <Text style={styles.disclosureTitle}>{item.title}</Text>
          <Text style={styles.disclosureLabel}>信息类型</Text><Text style={styles.disclosureText}>{item.information}</Text>
          <Text style={styles.disclosureLabel}>使用目的</Text><Text style={styles.disclosureText}>{item.purpose}</Text>
          <Text style={styles.disclosureLabel}>适用场景</Text><Text style={styles.disclosureText}>{item.scenario}</Text>
        </View>
      ))}
    </View>
  );
}
